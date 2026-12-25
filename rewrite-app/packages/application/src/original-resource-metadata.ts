import { SAXParser } from 'parse5-sax-parser';
import iconv from 'iconv-lite';
const schema = 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json';
const metadataV3Schema = 'https://raw.githubusercontent.com/verona-interfaces/verona-module-metadata/master/verona-module-metadata.schema.json';
export type NativeCatalogVersion = 'default' | '19.0' | '19.2';
const sourceUpperCase = (value: string) => value.replace(/[a-z]/g, letter => letter.toUpperCase());
const isSourceTruthy = (value: string) => value !== '' && value !== '0';
const sourceScalarText = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value) : typeof value === 'boolean' ? (value ? '1' : '') : value === null ? '' : 'Array';
const phpMaxInteger = 9223372036854775807n;
const parseSourceInteger = (value: string | undefined): bigint => {
    const prefix = /^[\t\n\r\f\v ]*([+]?\d+(?:[eE][+]?\d+)?)/.exec(value ?? '')?.[1];
    if (!prefix)
        return 0n;
    let result: bigint;
    if (/[eE]/.test(prefix)) {
        const number = Number(prefix);
        if (!Number.isFinite(number))
            return 0n;
        result = BigInt(Math.trunc(number));
    }
    else
        result = BigInt(prefix);
    return result > phpMaxInteger ? phpMaxInteger : result;
};
const formatSourceVersion = (major: bigint, minor: bigint, patch: bigint, label: string) => {
    const text = `${major}.${minor}.${patch}${isSourceTruthy(label) ? '-' + label : ''}`;
    return text === '0.0.0' ? '' : text;
};
export function splitOriginalResourceVersion(value: string) {
    const parts = value.split(/[.-]/), major = parseSourceInteger(parts[0]), minor = parseSourceInteger(parts[1]), patch = parseSourceInteger(parts[2]), label = parts[3] ?? '';
    return { major, minor, patch, label, text: formatSourceVersion(major, minor, patch, label) };
}
export function guessOriginalResourceName(value: string) {
    const match = /^(\D+?)[@V-]?((\d+)(\.\d+)?(\.\d+)?(-\S+?)?)?(.\D{3,4})?$/.exec(value);
    const moduleId = match?.[1] ?? '', major = parseSourceInteger(match?.[3]), minor = parseSourceInteger(match?.[4]?.slice(1)), patch = parseSourceInteger(match?.[5]?.slice(1)), label = match?.[6]?.slice(1) ?? '';
    return { moduleId, major, minor, patch, label, text: formatSourceVersion(major, minor, patch, label) };
}
const readTranslation = (value: unknown, context: boolean): string => {
    // PHP's associative arrays represent both JSON lists and objects. Missing
    // translations are allowed; malformed selected values fail its string type.
    if (value == null) return '';
    if (typeof value !== 'object') throw new TypeError('Invalid translation type');
    const rows = value as Record<string, unknown>;
    const entries = Object.values(rows);
    if (!entries.length) return '';
    let chosen: unknown;
    if (context) chosen = rows.de ?? rows.en ?? entries[0];
    else {
        const property = (entry: unknown, key: string): unknown => {
            if (typeof entry === 'string') throw new TypeError('Invalid translation entry');
            return entry && typeof entry === 'object' ? (entry as Record<string, unknown>)[key] : undefined;
        };
        let preferred: unknown;
        for (const language of ['de', 'en']) {
            preferred = entries.find(entry => {
                const lang = property(entry, 'lang');
                return lang === language || lang === true;
            });
            if (preferred !== undefined) break;
        }
        chosen = property(preferred ?? rows['0'], 'value');
    }
    if (typeof chosen !== 'string') throw new TypeError('Invalid translation value');
    return chosen;
};
const allowedHtmlEncodings = new Set(['utf8', 'utf-8', 'utf16', 'utf-16', 'utf16le', 'utf-16le', 'utf16be', 'utf-16be', 'iso-8859-1', 'iso8859-1', 'latin1', 'windows-1252', 'cp1252', 'ascii', 'us-ascii', 'shift_jis', 'shift-jis', 'sjis', 'euc-jp', 'gb2312', 'gbk', 'big5']);
type HtmlMetadata = {
    encoding?: string;
    title?: string;
    legacy?: Record<string, string>;
    raw?: string;
    metadata?: Record<string, unknown>;
    jsonError?: string;
};

const isCurrentMetadata = (metadata: HtmlMetadata['metadata'], allowV3: boolean) => metadata?.$schema === schema ||
    (allowV3 && typeof metadata?.metadataVersion === 'string' && /^3(?:\.|$)/u.test(metadata.metadataVersion));
const isContextMetadata = (metadata?: Record<string, unknown>) =>
    metadata?.['@context'] === 'https://w3id.org/iqb/verona-modules';

// Single-file players can contain unmatched </noscript> tags. Use an inert HTML
// tokenizer and stop after the metadata, before the multi-megabyte player code.
function scanHtml(text: string, detectEncoding: boolean, allowV3: boolean): HtmlMetadata {
    const parser = new SAXParser();
    const result: HtmlMetadata = {};
    let collecting: 'title' | 'script' | undefined, stopped = false;
    const stop = () => { stopped = true; parser.stop(); };
    parser.on('startTag', ({tagName, attrs}) => {
        if (tagName === 'title' && result.title === undefined) {
            collecting = 'title';
            result.title = '';
        } else if (tagName === 'script' && result.raw === undefined &&
            attrs.some(attr => attr.name === 'type' && attr.value === 'application/ld+json')) {
            collecting = 'script';
            result.raw = '';
        } else if (tagName === 'meta') {
            const meta = Object.fromEntries(attrs.map(attr => [attr.name, attr.value]));
            if (detectEncoding) {
                const charset = (meta.charset || (meta['http-equiv']?.toLowerCase() === 'content-type'
                    ? /charset\s*=\s*([^\s;"']+)/i.exec(meta.content ?? '')?.[1] : ''))?.toLowerCase();
                if (charset && allowedHtmlEncodings.has(charset)) {
                    result.encoding = charset;
                    stop();
                }
            }
            if (!result.legacy && meta.name === 'application-name' && isSourceTruthy(meta.content ?? ''))
                result.legacy = meta;
        }
    });
    parser.on('text', ({text}) => {
        if (collecting === 'title') result.title += text;
        if (collecting === 'script') result.raw += text;
    });
    const readScript = () => {
        try {
            const value: unknown = JSON.parse(result.raw || '{}');
            if (value && typeof value === 'object' && !Array.isArray(value))
                result.metadata = value as Record<string, unknown>;
        } catch (error) {
            result.jsonError = /control character/i.test(String(error))
                ? 'Unexpected control character found' : 'Syntax error, malformed JSON';
        }
    };
    parser.on('endTag', ({tagName}) => {
        if (tagName !== collecting) return;
        collecting = undefined;
        if (tagName === 'script') {
            readScript();
            if (!detectEncoding && (isCurrentMetadata(result.metadata, allowV3) || isContextMetadata(result.metadata))) stop();
        }
    });
    for (let offset = 0; !stopped && offset < text.length; offset += 16384)
        parser.write(text.slice(offset, offset + 16384));
    parser.end();
    if (collecting === 'script' && !stopped) readScript();
    return result;
}

function parseSourceHtmlDocument(text: string, sourceBytes: Uint8Array | undefined, allowV3: boolean): HtmlMetadata {
    const bytes = sourceBytes ? Buffer.from(sourceBytes.buffer, sourceBytes.byteOffset, sourceBytes.byteLength) : Buffer.from(text);
    const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 'utf8' :
        bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf16be' : '';
    if (bom) return scanHtml(iconv.decode(bytes, bom), false, allowV3);
    const ascii = bytes.toString('latin1');
    const declaration = /^\s*<\?xml\b[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(ascii)?.[1]?.toLowerCase();
    if (declaration && allowedHtmlEncodings.has(declaration)) return scanHtml(iconv.decode(bytes, declaration), false, allowV3);
    const initial = scanHtml(ascii, true, allowV3);
    return initial.encoding ? scanHtml(iconv.decode(bytes, initial.encoding), false, allowV3) : initial;
}

/** Inert Source ResourceFile metadata. Its HTML parser defaults to Latin-1;
 * original bytes are used so declared/BOM encodings remain meaningful. The
 * separate catalog channel never echoes arbitrary schema values or snippets. */
export function inspectOriginalHtmlResource(fileName: string, sourceText: string, sourceBytes?: Uint8Array,
    nativeCatalogVersion?: NativeCatalogVersion) {
    const name = fileName.split(/[\\/]/).at(-1) ?? fileName;
    const warnings: string[] = [], catalogWarnings: string[] = [], info: string[] = [], errors: string[] = [];
    const warning = (message: string, catalogMessage = message) => { warnings.push(message); catalogWarnings.push(catalogMessage); };
    const allowV3 = nativeCatalogVersion !== '19.0';
    const {raw, metadata, jsonError, title, legacy} = parseSourceHtmlDocument(sourceText, sourceBytes, allowV3);
    const current = isCurrentMetadata(metadata, allowV3), context = !current && isContextMetadata(metadata);
    let moduleId = '', moduleType = '', rawVersion = '', veronaVersion: string | null = null, label = '', description = '';
    if (current || context) {
        const id = metadata?.[context ? '@id' : 'id'], declaredVersion = metadata?.version, spec = metadata?.[context ? 'apiVersion' : 'specVersion'], type = metadata?.[context ? '@type' : 'type'];
        if ([id, declaredVersion, spec, type].some(value => typeof value !== 'string'))
            errors.push('Die Modulmetadaten enthalten einen ungültigen Feldtyp.');
        moduleId = typeof id === 'string' ? id : '';
        moduleType = typeof type === 'string' ? type : '';
        if (current && nativeCatalogVersion === '19.2')
            moduleType = moduleType.replace(/[A-Z]/g, letter => letter.toLowerCase());
        rawVersion = typeof declaredVersion === 'string' ? declaredVersion : '';
        veronaVersion = typeof spec === 'string' ? spec : null;
        try {
            // IQB's DOMDocument consumes literal closing tags inside JSON-LD
            // before decoding JSON. Escaped slashes survive. Restrict this
            // display quirk to native translations, keeping IDs and bytes intact.
            const translations = nativeCatalogVersion && raw?.includes('</')
                ? JSON.parse(raw.replace(/<\/[a-z][a-z0-9._:-]*[\t\n\r\f ]*>/gi, '')) as Record<string, unknown>
                : metadata;
            label = readTranslation(translations?.name, context);
            description = readTranslation(translations?.description, context);
        } catch {
            errors.push('Die Modulmetadaten enthalten einen ungültigen Feldtyp.');
        }
        if (context)
            warning('Deprecated meta-data-format found!');
    }
    else {
        label = title ?? '';
        if (legacy) {
            moduleId = legacy.content!;
            moduleType = 'player';
            rawVersion = legacy['data-version'] ?? '';
            veronaVersion = legacy['data-api-version'] ?? '';
            description = legacy['data-description'] ?? '';
            warning('Metadata in meta-tag is deprecated!');
        } else if (raw === undefined) warning('No Metadata Element');
        else if (jsonError) warning('Could not read metadata: JSON Error: ' + jsonError);
        else if (metadata?.$schema == null) warning('Could not read metadata: $schema missing');
        else if (!allowV3 && metadata.$schema === metadataV3Schema) warning('Wrong metadata-schema: ' + metadataV3Schema);
        else warning('Wrong metadata-schema: ' + sourceScalarText(metadata.$schema), 'Die Metadaten verwenden kein unterstütztes Schema.');
    }
    if (current && moduleType.toLowerCase() === 'widget') {
        if (typeof metadata?.model !== 'string' || !metadata.model) errors.push('Widget without model.');
        if (Number(veronaVersion?.split('.')[0]) !== 1) errors.push('Unsupported Verona Widget API version.');
    }
    let parsed = splitOriginalResourceVersion(rawVersion);
    if (!parsed.text) {
        const guessed = guessOriginalResourceName(name);
        moduleId = guessed.moduleId;
        parsed = guessed;
        warning('Metadata missing. Version guessed from Filename.');
    }
    if (!isSourceTruthy(label) && isSourceTruthy(moduleId))
        label = moduleId + (parsed.text ? '-' + parsed.text : '');
    if (veronaVersion && isSourceTruthy(veronaVersion))
        info.push(`Verona-Version: ${veronaVersion}`);
    if (isSourceTruthy(moduleId) && parsed.text) {
        const recommended = `${moduleId}-${parsed.major}.${parsed.minor}.html`;
        if (name !== recommended)
            warning(`Non-Standard-Filename: \`${recommended}\` expected.`);
    }
    return { identifier: sourceUpperCase(`${moduleId}-${parsed.major}.${parsed.minor}`), moduleId, effectiveVersion: parsed.text,
        veronaModel: nativeCatalogVersion === '19.2' && current && typeof metadata?.model === 'string'
            && isSourceTruthy(metadata.model) ? metadata.model : undefined,
        widgetModel: current && moduleType.toLowerCase() === 'widget' && typeof metadata?.model === 'string' ? metadata.model : undefined,
        moduleType: isSourceTruthy(moduleType) ? moduleType : null,
        moduleVersion: isSourceTruthy(moduleType) ? parsed.text : null, veronaVersion: isSourceTruthy(moduleType) ? veronaVersion : null, label, description, warnings, catalogWarnings, info, errors };
}

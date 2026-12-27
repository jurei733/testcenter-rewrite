type TimeFacet = {
  name: string;
  sourceDocument: string;
  diagnosticCode: string;
};

type Sources = {
  timedSystemBookletXml: string;
  allowedLeaveSystemBookletXml: string;
  completionSystemBookletXml: string;
  lockSystemBookletXml: string;
};

export function makeTimeFacetCases({
  timedSystemBookletXml,
  allowedLeaveSystemBookletXml,
  completionSystemBookletXml,
  lockSystemBookletXml
}: Sources): TimeFacet[] {
  return [
    {
      name: "time-max-minutes",
      sourceDocument: timedSystemBookletXml.replace(
        'minutes="2"',
        'minutes="later"'
      ),
      diagnosticCode: "testcenter_xml_time_max_invalid"
    },
    {
      name: "time-max-non-positive",
      sourceDocument: timedSystemBookletXml.replace(
        'minutes="2"',
        'minutes="0"'
      ),
      diagnosticCode: "testcenter_xml_time_max_invalid"
    },
    {
      name: "time-max-leave",
      sourceDocument: allowedLeaveSystemBookletXml.replace(
        /leave\s*=\s*"allowed"/,
        'leave="sometimes"'
      ),
      diagnosticCode: "testcenter_xml_time_max_leave_invalid"
    },
    {
      name: "time-max-whitespace-padded-leave",
      sourceDocument: allowedLeaveSystemBookletXml.replace(
        /leave\s*=\s*"allowed"/,
        'leave=" allowed "'
      ),
      diagnosticCode: "testcenter_xml_time_max_leave_invalid"
    },
    {
      name: "completion-policy",
      sourceDocument: completionSystemBookletXml.replace(
        'presentation="ON"',
        'presentation="SOMETIMES"'
      ),
      diagnosticCode: "testcenter_xml_navigation_restriction_invalid"
    },
    {
      name: "whitespace-padded-completion-policy",
      sourceDocument: completionSystemBookletXml.replace(
        'presentation="ON"',
        'presentation=" ON "'
      ),
      diagnosticCode: "testcenter_xml_navigation_restriction_invalid"
    },
    {
      name: "lock-confirm",
      sourceDocument: lockSystemBookletXml.replace(
        'confirm="true"',
        'confirm="yes"'
      ),
      diagnosticCode: "testcenter_xml_lock_after_leaving_confirm_invalid"
    },
    {
      name: "lock-scope",
      sourceDocument: lockSystemBookletXml.replace(
        /scope\s*=\s*"unit"/,
        'scope="session"'
      ),
      diagnosticCode: "testcenter_xml_lock_after_leaving_scope_invalid"
    },
    {
      name: "whitespace-padded-lock-scope",
      sourceDocument: lockSystemBookletXml.replace(
        /scope\s*=\s*"unit"/,
        'scope=" unit "'
      ),
      diagnosticCode: "testcenter_xml_lock_after_leaving_scope_invalid"
    },
    {
      name: "unit-label",
      sourceDocument: timedSystemBookletXml.replace(
        /(<Unit id="CY-Unit\.Sample-101") label="[^"]+"/,
        "$1"
      ),
      diagnosticCode: "testcenter_xml_unit_label_missing"
    },
    {
      name: "testlet-id",
      sourceDocument: timedSystemBookletXml.replace(
        '<Testlet id="Tslt1"',
        "<Testlet"
      ),
      diagnosticCode: "testcenter_xml_testlet_id_missing"
    }
  ];
}

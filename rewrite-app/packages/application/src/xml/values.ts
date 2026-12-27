export const parseTestcenterXmlBoolean = (value: string | null): boolean | null => {
  switch (value?.trim()) {
    case "true":
    case "1":
      return true;
    case "false":
    case "0":
      return false;
    default:
      return null;
  }
};

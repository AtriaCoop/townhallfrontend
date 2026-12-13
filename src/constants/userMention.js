export const CARRIAGE_RETURN_REGEX = /\r/g;
export const MENTION_QUERY_REGEX = /(?:^|\s)@([^\s\n@]*(?:\s+[^\s\n@]*)?\s*)$/;
export const MENTION_REPLACEMENT_QUERY_REGEX = /^([A-Za-z]*(?: [A-Za-z]*)?)/;
export const OPTIONAL_SINGLE_WHITESPACE_REGEX = /^\s?$/;
export const NAME_WORD_START_REGEX = /(^|[\s'-])\p{L}/gu;

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { fetchMentions } from "@/api/user";
import {
  CARRIAGE_RETURN_REGEX,
  MENTION_QUERY_REGEX,
  NAME_WORD_START_REGEX,
  OPTIONAL_SINGLE_WHITESPACE_REGEX,
} from "@/constants/userMention";
import useDebounce from "@/hooks/useDebounce";
import styles from "./PostMentionInput.module.scss";

const MAX_MENTION_RESULTS = 8;

function getPlainText(element) {
  return (element.innerText || "").replace(CARRIAGE_RETURN_REGEX, "");
}

function capitalizeFullName(fullName) {
  return fullName
    .toLocaleLowerCase()
    .replace(NAME_WORD_START_REGEX, (character) =>
      character.toLocaleUpperCase()
    );
}

function getCaretOffset(element) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const range = document.createRange();
  range.selectNodeContents(element);
  range.setEnd(selection.anchorNode, selection.anchorOffset);
  return range.toString().length;
}

function getRangeAtTextOffset(element, offset) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node;
  let textOffset = 0;

  while ((node = walker.nextNode())) {
    const nextOffset = textOffset + node.textContent.length;

    if (offset <= nextOffset) {
      const range = document.createRange();
      range.setStart(node, Math.max(0, offset - textOffset));
      range.collapse(true);
      return range;
    }

    textOffset = nextOffset;
  }

  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  return range;
}

function getMentionOffsets(element, mention) {
  const before = document.createRange();
  before.selectNodeContents(element);
  before.setEndBefore(mention);

  const after = document.createRange();
  after.selectNodeContents(element);
  after.setEndAfter(mention);

  return [before.toString().length, after.toString().length];
}

function initializeMentionContent(element, text, mentionedUsers) {
  const users = mentionedUsers.filter(
    (user) => user?.id != null && user.full_name
  );

  if (users.length === 0) {
    element.textContent = text;
    return;
  }

  const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const mentionPattern = new RegExp(
    `(^|\\s)@(${users
      .map((user) => escapeRegex(user.full_name))
      .sort((a, b) => b.length - a.length)
      .join("|")})(?=$|[\\s.,!?;:)\\]}])`,
    "giu"
  );

  const fragment = document.createDocumentFragment();
  let textOffset = 0;

  for (const match of text.matchAll(mentionPattern)) {
    const mentionStart = match.index + match[1].length;
    const mentionEnd = match.index + match[0].length;

    const user = users.find(
      (candidate) =>
        candidate.full_name.toLocaleLowerCase() ===
        match[2].toLocaleLowerCase()
    );

    fragment.append(
      document.createTextNode(text.slice(textOffset, mentionStart))
    );

    const mention = document.createElement("span");
    mention.className = styles.mention;
    mention.dataset.mentionId = String(user.id);
    mention.contentEditable = "false";
    mention.textContent = `@${match[2]}`;

    fragment.append(mention);
    textOffset = mentionEnd;
  }

  fragment.append(document.createTextNode(text.slice(textOffset)));
  element.replaceChildren(fragment);
}

const PostMentionInput = forwardRef(function PostMentionInput(
  {
    value,
    initialValue = "",
    initialMentionedUsers = [],
    onChange,
    onMentionedUserIdsChange,
    onFocus,
    expanded,
    maxLength,
    className = "",
    placeholder = "What's on your mind?",
  },
  ref
) {
  const inputRef = useRef(null);
  const triggerRangeRef = useRef(null);
  const selectedMentionRef = useRef(null);
  const initializedRef = useRef(false);
  const previousValueRef = useRef(value);

  // Stores the exact query that returned no results.
  const failedMentionQueryRef = useRef(null);

  const [mentionQuery, setMentionQuery] = useState(null);
  const [mentionResults, setMentionResults] = useState([]);
  const [isLoadingMentions, setIsLoadingMentions] = useState(false);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);

  const debouncedMentionQuery = useDebounce(mentionQuery, 300);

  function syncMentionedUserIds(element) {
    const mentionedUserIds = Array.from(
      new Set(
        Array.from(element.querySelectorAll("[data-mention-id]"))
          .map((mention) => Number(mention.dataset.mentionId))
          .filter(Number.isInteger)
      )
    );

    onMentionedUserIdsChange?.(mentionedUserIds);
  }

  useEffect(() => {
    if (!initializedRef.current && inputRef.current) {
      initializeMentionContent(
        inputRef.current,
        initialValue,
        initialMentionedUsers
      );

      initializedRef.current = true;
    }

    if (
      value === "" &&
      previousValueRef.current !== "" &&
      inputRef.current
    ) {
      inputRef.current.replaceChildren();
      triggerRangeRef.current = null;
      selectedMentionRef.current = null;
      failedMentionQueryRef.current = null;

      setMentionQuery(null);
      onMentionedUserIdsChange?.([]);
    }

    previousValueRef.current = value;
  }, [value, onMentionedUserIdsChange]);

  // Search for matching users.
  useEffect(() => {
    if (mentionQuery === null) {
      setMentionResults([]);
      setIsLoadingMentions(false);
      return undefined;
    }

    const failedQuery = failedMentionQueryRef.current;
    const currentQuery = mentionQuery.toLowerCase();

    // If the failed first name is unchanged or the user
    // is only adding a last name, do not make another API call.
    if (
      failedQuery &&
      (
        currentQuery === failedQuery.toLowerCase() ||
        currentQuery.startsWith(
          failedQuery.toLowerCase() + " "
        )
      )
    ) {
      setMentionResults([]);
      setIsLoadingMentions(false);
      return undefined;
    }

    if (mentionQuery !== debouncedMentionQuery) {
      setMentionResults([]);
      setIsLoadingMentions(true);
      return undefined;
    }

    let isCurrentRequest = true;

    setMentionResults([]);
    setIsLoadingMentions(true);

    fetchMentions(debouncedMentionQuery)
      .then((results) => {
        if (isCurrentRequest) {
          const limitedResults = results.slice(
            0,
            MAX_MENTION_RESULTS
          );

          setMentionResults(limitedResults);

          if (limitedResults.length === 0) {
            failedMentionQueryRef.current = debouncedMentionQuery;
          } else {
            failedMentionQueryRef.current = null;
          }
        }
      })
      .catch((error) => {
        if (isCurrentRequest) {
          console.error("Failed to fetch mentions:", error);
          setMentionResults([]);
        }
      })
      .finally(() => {
        if (isCurrentRequest) {
          setIsLoadingMentions(false);
        }
      });

    return () => {
      isCurrentRequest = false;
    };
  }, [mentionQuery, debouncedMentionQuery]);

  function updateMentionQuery(element) {
    const caretOffset = getCaretOffset(element);
    if (caretOffset === null) return;

    const textBeforeCaret = getPlainText(element).slice(
      0,
      caretOffset
    );

    const match = textBeforeCaret.match(MENTION_QUERY_REGEX);
    const query = match?.[1];

    setActiveMentionIndex(0);

    if (query === undefined || query.startsWith(" ")) {
      triggerRangeRef.current = null;
      failedMentionQueryRef.current = null;
      setMentionQuery(null);
      return;
    }

    const newStart = caretOffset - query.length - 1;

    // Reset the failed query when a new @ mention begins.
    if (
      triggerRangeRef.current === null ||
      triggerRangeRef.current.start !== newStart
    ) {
      failedMentionQueryRef.current = null;
    }

    triggerRangeRef.current = {
      start: newStart,
      end: caretOffset,
    };

    setMentionQuery(query.trim());
  }

  function handleInput() {
    const element = inputRef.current;
    if (!element) return;

    selectedMentionRef.current = null;

    const text = getPlainText(element);

    if (!text && element.childNodes.length > 0) {
      element.replaceChildren();
    }

    onChange(text);
    syncMentionedUserIds(element);
    updateMentionQuery(element);
  }

  function insertText(text) {
    const element = inputRef.current;
    if (!element) return;

    element.focus();

    const selection = window.getSelection();

    let range = selection?.rangeCount
      ? selection.getRangeAt(0)
      : null;

    if (!range || !element.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
    }

    range.deleteContents();

    const textNode = document.createTextNode(text);
    range.insertNode(textNode);

    range.setStartAfter(textNode);
    range.collapse(true);

    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }

    selectedMentionRef.current = null;

    onChange(getPlainText(element));
    syncMentionedUserIds(element);
    updateMentionQuery(element);
  }

  useImperativeHandle(ref, () => ({ insertText }), []);

  function handleMentionSelect(member) {
    const element = inputRef.current;
    const triggerRange = triggerRangeRef.current;

    if (!element || !triggerRange) return;

    const range = getRangeAtTextOffset(
      element,
      triggerRange.start
    );

    const endRange = getRangeAtTextOffset(
      element,
      triggerRange.end
    );

    range.setEnd(
      endRange.startContainer,
      endRange.startOffset
    );

    range.deleteContents();

    const mention = document.createElement("span");

    mention.className = styles.mention;
    mention.dataset.mentionId = String(member.id);
    mention.contentEditable = "false";
    mention.textContent = `@${capitalizeFullName(member.full_name)}`;

    const trailingSpace = document.createTextNode(" ");

    range.insertNode(mention);
    mention.after(trailingSpace);

    const nextCaret = document.createRange();

    nextCaret.setStartAfter(trailingSpace);
    nextCaret.collapse(true);

    const selection = window.getSelection();

    selection.removeAllRanges();
    selection.addRange(nextCaret);

    triggerRangeRef.current = null;
    selectedMentionRef.current = null;
    failedMentionQueryRef.current = null;

    setMentionQuery(null);
    setActiveMentionIndex(0);

    element.focus();

    onChange(getPlainText(element));
    syncMentionedUserIds(element);
  }

  function removeSelectedMention() {
    const mention = selectedMentionRef.current;

    if (!mention?.parentNode) return false;

    const selection = window.getSelection();

    if (!selection || selection.rangeCount === 0) {
      return false;
    }

    const selectedRange = selection.getRangeAt(0);

    const index = Array.prototype.indexOf.call(
      mention.parentNode.childNodes,
      mention
    );

    if (
      selectedRange.startContainer !== mention.parentNode ||
      selectedRange.endContainer !== mention.parentNode ||
      selectedRange.startOffset !== index ||
      selectedRange.endOffset !== index + 1
    ) {
      return false;
    }

    const caret = document.createRange();

    caret.setStartBefore(mention);
    caret.collapse(true);

    mention.remove();

    selection.removeAllRanges();
    selection.addRange(caret);

    selectedMentionRef.current = null;

    const element = inputRef.current;

    if (element) {
      onChange(getPlainText(element));
      syncMentionedUserIds(element);
    }

    return true;
  }

  function handleKeyDown(event) {
    if (
      event.key === "Enter" &&
      (mentionQuery === null || mentionResults.length === 0)
    ) {
      event.preventDefault();
      insertText("\n");
      return;
    }

    const element = inputRef.current;
    if (!element) return;

    if (event.key === "Backspace") {
      if (removeSelectedMention()) {
        event.preventDefault();
        return;
      }

      selectedMentionRef.current = null;

      const caretOffset = getCaretOffset(element);
      const selection = window.getSelection();

      if (
        caretOffset === null ||
        !selection?.isCollapsed
      ) {
        return;
      }

      const text = getPlainText(element);

      const mentions = Array.from(
        element.querySelectorAll("[data-mention-id]")
      ).reverse();

      const precedingMention = mentions.find((mention) => {
        const [, mentionEnd] = getMentionOffsets(
          element,
          mention
        );

        const between = text.slice(
          mentionEnd,
          caretOffset
        );

        return (
          mentionEnd <= caretOffset &&
          OPTIONAL_SINGLE_WHITESPACE_REGEX.test(between)
        );
      });

      if (precedingMention) {
        event.preventDefault();

        const range = document.createRange();

        range.selectNode(precedingMention);

        selection.removeAllRanges();
        selection.addRange(range);

        selectedMentionRef.current = precedingMention;
        triggerRangeRef.current = null;

        setMentionQuery(null);
      }

      return;
    }

    selectedMentionRef.current = null;

    if (
      mentionQuery === null ||
      mentionResults.length === 0
    ) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();

      setActiveMentionIndex(
        (index) => (index + 1) % mentionResults.length
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();

      setActiveMentionIndex(
        (index) =>
          (index - 1 + mentionResults.length) %
          mentionResults.length
      );
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();

      handleMentionSelect(
        mentionResults[activeMentionIndex]
      );
    } else if (event.key === "Escape") {
      triggerRangeRef.current = null;
      failedMentionQueryRef.current = null;
      setMentionQuery(null);
    }
  }

  function handlePaste(event) {
    event.preventDefault();

    insertText(
      event.clipboardData.getData("text/plain")
    );
  }

  return (
    <div className={styles.inputWrapper}>
      <div
        ref={inputRef}
        className={`${styles.input} ${className} ${
          expanded ? styles.inputExpanded : ""
        } ${
          maxLength && value.length > maxLength
            ? styles.inputError
            : ""
        }`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Post content"
        aria-multiline="true"
        aria-autocomplete="list"
        aria-expanded={
          mentionQuery !== null &&
          (isLoadingMentions || mentionResults.length > 0)
        }
        aria-controls="post-mention-suggestions"
        data-placeholder={placeholder}
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onFocus={onFocus}
        onBlur={() => {
          triggerRangeRef.current = null;
          setMentionQuery(null);
        }}
        onMouseUp={() => {
          selectedMentionRef.current = null;
        }}
      />

      {mentionQuery !== null &&
        (isLoadingMentions || mentionResults.length > 0) && (
          <ul
            id="post-mention-suggestions"
            className={styles.suggestions}
            role="listbox"
            aria-label="People to mention"
          >
            {isLoadingMentions ? (
              <li className={styles.message} role="status">
                Searching people...
              </li>
            ) : mentionResults.length > 0 ? (
              mentionResults.map((member, index) => (
                <li key={member.id}>
                  <button
                    type="button"
                    className={`${
                      styles.option
                    } ${
                      index === activeMentionIndex
                        ? styles.optionActive
                        : ""
                    }`}
                    role="option"
                    aria-selected={
                      index === activeMentionIndex
                    }
                    onMouseDown={(event) =>
                      event.preventDefault()
                    }
                    onClick={() =>
                      handleMentionSelect(member)
                    }
                  >
                    <img
                      src={
                        member.profile_image ||
                        "/assets/ProfileImage.jpg"
                      }
                      alt=""
                      className={styles.avatar}
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src =
                          "/assets/ProfileImage.jpg";
                      }}
                    />

                    <span>{member.full_name}</span>
                  </button>
                </li>
              ))
            ) : (
              <li className={styles.message} role="status">
                No people found.
              </li>
            )}
          </ul>
        )}
    </div>
  );
});

export default PostMentionInput;

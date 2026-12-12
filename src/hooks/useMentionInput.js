// hooks/useMentionInput.js
import { useState, useRef } from 'react';
import { fetchMentions } from '@/api/user';
import { MENTION_REPLACEMENT_QUERY_REGEX } from '@/constants/userMention';

export const useMentionInput = (initialValue = "", mentionChipClassName = "", maxLength = "") => {
  const [input, setInput] = useState(initialValue);
  const [showMentionUI, setShowMentionUI] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionResults, setMentionResults] = useState([]);
  const [charLength, setCharLength] = useState(initialValue.length);
  const divRef = useRef(null);

  const handleInput = (e) => {
    const rawText = e.currentTarget.innerText;
    const text = rawText.trim() === '' ? '' : rawText; // Only trim if completely empty
    
    // Check maxLength limit if provided
    if (maxLength && text.length > maxLength) {
      // For contentEditable divs, we need to restore the previous content
      if (divRef.current) {
        // Restore the previous HTML content
        const previousHTML = divRef.current.getAttribute('data-previous-html') || '';
        divRef.current.innerHTML = previousHTML;
        // Set cursor to end
        const range = document.createRange();
        const sel = window.getSelection();
        range.selectNodeContents(divRef.current);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      return;
    }
    
    // Store the previous HTML before updating
    if (divRef.current) {
      divRef.current.setAttribute('data-previous-html', divRef.current.innerHTML);
    }
    
    // Store the innerText from the editable div
    setInput(text);
    setCharLength(text.length);
    // Use '@' to Trigger Mention UI
    const lastAt = text.lastIndexOf("@");
    // If not found lastAt would return -1
    if (lastAt === -1) {
      setShowMentionUI(false);
      setMentionQuery("");
      return;
    }
    // Grab the text after the '@'
    const query = text.slice(lastAt + 1);
    // Regex pattern to stop detecting Mention
    // Allows only one space (since we're parsing full name)
    // punctuation or new line will escape
    const regex = /^([A-Za-z]*)(?: [A-Za-z]*)?$/
    if (regex.test(query)) {
      setShowMentionUI(true);
      setMentionQuery(query);
      fetchMentions(query).then(results => {
        // Filter mentions based on maxLength if provided
        if (maxLength) {
          const beforeAt = text.slice(0, lastAt);
          const filteredResults = results.map(user => {
            const mentionText = `@${user.full_name} `;
            const newTextLength = beforeAt.length + mentionText.length;
            return {
              ...user,
              disabled: newTextLength > maxLength
            };
          });
          setMentionResults(filteredResults);
        } else {
          setMentionResults(results);
        }
      });
    } else {
      setShowMentionUI(false);
      setMentionQuery("");
    }
  };

  // Parses the text and inserts a <span> for Mention so we can style it
  // Since we're working with a editable <div> rather than <textarea>, we can add HTML tags
  const handleMentionSelect = (user) => {
    if (!divRef.current) return;
    
    // Get the current selection
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    
    // Get current HTML content and preserve existing mention spans
    const currentHTML = divRef.current.innerHTML;
    const rawText = divRef.current.innerText;
    const currentText = rawText.trim() === '' ? '' : rawText; // Only trim if completely empty
    const lastAtIndex = currentText.lastIndexOf("@");
    
    if (lastAtIndex === -1) return;
    
    // Check if the mention is disabled (would exceed maxLength)
    if (user.disabled) {
      // Don't insert the mention if it's disabled, but keep the UI open
      return;
    }
    
    // Find the text before the @ symbol
    const beforeAt = currentText.slice(0, lastAtIndex);
    
    // Calculate how much text to remove (the @ symbol + the query)
    // The query is everything after the @ until the end or until a space/punctuation
    const afterAtSymbol = currentText.slice(lastAtIndex + 1);
    const queryMatch = afterAtSymbol.match(MENTION_REPLACEMENT_QUERY_REGEX);
    const queryLength = queryMatch ? queryMatch[0].length : 0;
    const textToRemoveLength = 1 + queryLength; // @ + query
    
    // Create a temporary div to work with the HTML
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = currentHTML;
    
    // Find the last @ symbol in the HTML and replace it with the mention span
    let found = false;
    const walker = document.createTreeWalker(
      tempDiv,
      NodeFilter.SHOW_TEXT,
      null,
      false
    );
    
    let node;
    let currentOffset = 0;
    
    while (node = walker.nextNode()) {
      const text = node.textContent;
      const atIndex = text.indexOf("@", currentOffset - currentOffset);
      
      if (atIndex !== -1 && currentOffset + atIndex >= lastAtIndex) {
        // Found the @ we want to replace
        const beforeText = text.slice(0, atIndex);
        
        // Calculate the position where the mention text ends in this node
        const mentionStartInNode = atIndex;
        const mentionEndInNode = Math.min(atIndex + textToRemoveLength, text.length);
        
        // Get text after the mention (if any)
        const afterText = text.slice(mentionEndInNode);
        
        // Create mention span
        const mentionSpan = document.createElement("span");
        mentionSpan.textContent = `@${user.full_name}`;
        mentionSpan.contentEditable = "false";
        mentionSpan.className = mentionChipClassName;
        
        // Replace the text node with the mention span and remaining text
        const beforeNode = document.createTextNode(beforeText);
        const afterNode = document.createTextNode(afterText);
        const spaceNode = document.createTextNode(" ");
        
        node.parentNode.insertBefore(beforeNode, node);
        node.parentNode.insertBefore(mentionSpan, node);
        node.parentNode.insertBefore(spaceNode, node);
        node.parentNode.insertBefore(afterNode, node);
        node.parentNode.removeChild(node);
        
        found = true;
        break;
      }
      currentOffset += text.length;
    }
    
    if (found) {
      // Update the original div with the new HTML
      divRef.current.innerHTML = tempDiv.innerHTML;
      
      // Set cursor position after the mention
      const range = document.createRange();
      const mentionSpan = divRef.current.querySelector('span[contenteditable="false"]:last-of-type');
      if (mentionSpan && mentionSpan.nextSibling) {
        range.setStartAfter(mentionSpan.nextSibling); // After the space
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      
      divRef.current.focus();
      
      // Update plain text state
      const newText = beforeAt + `@${user.full_name} `;
      setInput(newText);
      setCharLength(newText.length);
    }
    
    // Hide mention UI
    setShowMentionUI(false);
    setMentionQuery("");
  };

  const clearInput = () => {
    setInput("");
    setCharLength(0);
    setMentionQuery("");
    if (divRef.current) {
      divRef.current.innerHTML = "";
    }
  };

  return {
    input,
    charLength,
    divRef,
    showMentionUI,
    mentionResults,
    handleInput,
    handleMentionSelect,
    clearInput
  };
};
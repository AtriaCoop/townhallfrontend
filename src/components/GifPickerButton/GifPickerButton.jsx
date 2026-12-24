import { useEffect, useRef, useState } from "react";
import Icon from "@/icons/Icon";
import { fetchTrendingGifs, searchGifs } from "@/api/post";
import styles from "./GifPickerButton.module.scss";

const SEARCH_DELAY_MS = 300;
const MAX_QUERY_LENGTH = 50; // The backend rejects longer searches.
const SKELETON_COUNT = 6;
const COLUMNS = [0, 1];

export default function GifPickerButton({ onSelect, disabled = false, placement = "bottom" }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState([]);
  const [status, setStatus] = useState("loading"); // "loading" | "ready" | "error"
  const [retryCount, setRetryCount] = useState(0);

  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const inputRef = useRef(null);
  const requestIdRef = useRef(0);

  const searchText = query.trim();

  // Load trending GIFs when there is no search text, otherwise search once typing pauses.
  useEffect(() => {
    if (!isOpen) return;

    // Number each request. A slow, older response no longer matches the latest number, so it is ignored.
    const requestId = ++requestIdRef.current;
    const isLatest = () => requestId === requestIdRef.current;

    setStatus("loading");

    const timer = setTimeout(async () => {
      try {
        const results = searchText ? await searchGifs(searchText) : await fetchTrendingGifs();
        if (!isLatest()) return;
        setGifs(results);
        setStatus("ready");
      } catch (error) {
        if (!isLatest()) return;
        console.error("Error loading GIFs:", error);
        setStatus("error");
      }
    }, searchText ? SEARCH_DELAY_MS : 0);

    return () => clearTimeout(timer);
  }, [isOpen, searchText, retryCount]);

  useEffect(() => {
    if (!isOpen) return;

    inputRef.current?.focus();

    const handleClickOutside = (e) => {
      if (!wrapperRef.current?.contains(e.target)) setIsOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    // Capture phase, because the emoji button stops mousedown from bubbling up to document.
    document.addEventListener("mousedown", handleClickOutside, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleTriggerClick = () => {
    setQuery("");
    setIsOpen((prev) => !prev);
  };

  const handleClearSearch = () => {
    setQuery("");
    inputRef.current?.focus();
  };

  const handleSelect = (gif) => {
    onSelect(gif);
    setIsOpen(false);
  };

  const renderResults = () => {
    if (status === "error") {
      return (
        <div className={styles.message} role="alert">
          <p>Couldn&apos;t load GIFs. Try again.</p>
          <button
            type="button"
            className={styles.retryButton}
            onClick={() => setRetryCount((prev) => prev + 1)}
          >
            Try again
          </button>
        </div>
      );
    }

    if (status === "loading") {
      return (
        <div className={styles.skeletonGrid} role="status" aria-label="Loading GIFs">
          {Array.from({ length: SKELETON_COUNT }, (_, i) => (
            <div key={i} className={styles.skeletonTile} />
          ))}
        </div>
      );
    }

    if (gifs.length === 0) {
      return (
        <p className={styles.message} role="status">
          {searchText ? `No GIFs found for "${searchText}"` : "No GIFs to show right now."}
        </p>
      );
    }

    // Deal the GIFs into two columns, so each keeps its own shape and the top results stay at the top.
    return (
      <div className={styles.grid}>
        {COLUMNS.map((column) => (
          <div key={column} className={styles.column}>
            {gifs
              .filter((_, i) => i % COLUMNS.length === column)
              .map((gif) => (
                <button
                  key={gif.id}
                  type="button"
                  className={styles.tile}
                  style={{ aspectRatio: `${gif.width} / ${gif.height}` }}
                  onClick={() => handleSelect(gif)}
                  aria-label={gif.title || "GIF"}
                >
                  <video
                    className={styles.tileMedia}
                    src={gif.preview_url}
                    poster={gif.still_url}
                    autoPlay
                    loop
                    muted
                    playsInline
                  />
                </button>
              ))}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className={styles.wrapper} ref={wrapperRef}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.iconButton}
        onClick={handleTriggerClick}
        disabled={disabled}
        aria-label="Add GIF"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <Icon name="gif" size={20} />
      </button>

      {isOpen && (
        <div
          className={`${styles.picker} ${placement === "top" ? styles.pickerTop : styles.pickerBottom}`}
          role="dialog"
          aria-label="Choose a GIF"
        >
          <div className={styles.searchBar}>
            <input
              ref={inputRef}
              type="text"
              className={styles.searchInput}
              placeholder="Search GIPHY"
              aria-label="Search GIPHY"
              value={query}
              maxLength={MAX_QUERY_LENGTH}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className={styles.clearButton}
                onClick={handleClearSearch}
                aria-label="Clear search"
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>

          <div className={styles.results}>{renderResults()}</div>

          <p className={styles.attribution}>Powered by GIPHY</p>
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import Icon from '@/icons/Icon';
import styles from "./PostGif.module.scss";

const MAX_HEIGHT_PX = 400;

export default function PostGif({ gif, onRemove }) {
  // Remember which video failed, so a new GIF gets a fresh try.
  const [failedUrl, setFailedUrl] = useState(null);
  const videoFailed = failedUrl === gif.video_url;
  const label = gif.title || "GIF";

  // Reserve the GIF's shape before it loads, capped at MAX_HEIGHT_PX tall.
  const boxStyle = {
    aspectRatio: `${gif.width} / ${gif.height}`,
    maxWidth: `min(100%, ${(MAX_HEIGHT_PX * gif.width) / gif.height}px)`,
  };

  return (
    <div className={styles.gifBox} style={boxStyle}>
      {videoFailed ? (
        <img className={styles.gifMedia} src={gif.still_url} alt={label} />
      ) : (
        <video
          className={styles.gifMedia}
          src={gif.video_url}
          poster={gif.still_url}
          autoPlay
          loop
          muted
          playsInline
          aria-label={label}
          onError={() => setFailedUrl(gif.video_url)}
        />
      )}

      {onRemove && (
        <button
          type="button"
          className={styles.removeGifButton}
          onClick={onRemove}
          aria-label="Remove GIF"
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

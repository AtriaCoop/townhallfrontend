import styles from "./Post.module.scss";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/router";
import CommentModal from "@/components/CommentModal/CommentModal";
import LikeModal from "@/components/LikeModal/LikeModal";
import TagCreationField from "@/components/TagCreationField/TagCreationField";
import Tag from "@/components/Tag/Tag";
import { getCookie } from "@/utils/authHelpers";
import PostMentionInput from "@/components/PostMentionInput/PostMentionInput";
import InlineComments from "@/components/InlineComments/InlineComments";
import ReactionPicker from "../ReactionPicker/ReactionPicker";
import { updatePost, addPostImages, deletePostImage } from "@/api/post";
import { authenticatedFetch } from "@/utils/authHelpers";
import Icon from "@/icons/Icon";
import { getReactionEmoji } from "@/constants/reactions";
import { BASE_URL } from "@/constants/api";

const MAX_IMAGES = 10;

export default function Post({
  fullName,
  organization,
  date,
  isVerified,
  content,
  mentionedUsers = [],
  members = [],
  postImages = [],
  links,
  comments,
  userId,
  currentUserId,
  userImage,
  tags,
  postId,
  setPosts,
  reactions = {},
  onTagClick,
  activeTagFilters = [],
  anonymous,
}) {
  const optionsRef = useRef(null);
  const router = useRouter();

  const [showOptions, setShowOptions] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [editText, setEditText] = useState(content.join("\n"));
  const [editMentionedUserIds, setEditMentionedUserIds] = useState(undefined);
  const [keptImages, setKeptImages] = useState([]);
  const [newImages, setNewImages] = useState([]);
  const [showComments, setShowComments] = useState(false);
  const [reportResponse, setReportResponse] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [tag, setTag] = useState("");
  const [editTags, setEditTags] = useState(tags);
  const [tagErrorText, setTagErrorText] = useState("");

  const isMyOwnPost = userId === currentUserId;
  const hideAuthorDetails = anonymous && !isMyOwnPost;
  const selectedMentionUsers = mentionedUsers.filter(
    (member) => member?.id != null && member.full_name,
  );
  const mentionPattern = selectedMentionUsers.length
    ? new RegExp(
        `(^|\\s)@(${selectedMentionUsers
          .map((member) => member.full_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .sort((a, b) => b.length - a.length)
          .join("|")})(?=$|[\\s.,!?;:)\\]}])`,
        "giu",
      )
    : null;

  function renderPostText(text) {
    const renderLinks = (plainText, keyPrefix) =>
      plainText.split(/(\s+)/).map((textPart, index) => {
        const isLink = /^https?:\/\/\S+$/.test(textPart);
        return isLink ? (
          <a
            key={`${keyPrefix}-${index}`}
            href={textPart}
            target="_blank"
            rel="noopener noreferrer"
          >
            {textPart}
          </a>
        ) : (
          textPart
        );
      });

    if (!mentionPattern) return renderLinks(text, "text");

    const parts = [];
    let textOffset = 0;
    for (const match of text.matchAll(mentionPattern)) {
      const matchStart = match.index;
      const mentionStart = matchStart + match[1].length;
      const mentionEnd = matchStart + match[0].length;
      const user = selectedMentionUsers.find(
        (member) =>
          member.id != null &&
          member.full_name?.toLocaleLowerCase() === match[2].toLocaleLowerCase(),
      );

      parts.push(...renderLinks(text.slice(textOffset, matchStart), `text-${matchStart}`));
      parts.push(match[1]);
      parts.push(
        <a
          key={`mention-${mentionStart}`}
          className={styles.postMention}
          href={`/ProfilePage/${user.id}`}
        >
          @{match[2]}
        </a>,
      );
      textOffset = mentionEnd;
    }

    parts.push(...renderLinks(text.slice(textOffset), `text-${textOffset}`));
    return parts;
  }

  // UPDATE POST
  async function handleUpdatePost() {
    setIsUpdating(true);
    try {
      // Image changes are handled separately from the post update.
      const updateResult = await updatePost(postId, {
        content: editText,
        tags: editTags,
        mentionedUserIds: editMentionedUserIds,
      });
      const responseMentionedUsers =
        updateResult?.post?.mentioned_users ?? updateResult?.mentioned_users;
      const updatedMentionedUsers = Array.isArray(responseMentionedUsers)
        ? responseMentionedUsers
        : editMentionedUserIds === undefined
          ? mentionedUsers
          : editMentionedUserIds
              .map((id) =>
                members.find((member) => Number(member.id) === Number(id)) ||
                mentionedUsers.find((member) => Number(member.id) === Number(id)),
              )
              .filter(Boolean);

      // delete images
      const keptIds = new Set(keptImages.map((img) => img.id));
      const removedIds = postImages
        .map((img) => img.id)
        .filter((id) => !keptIds.has(id));

      await Promise.all(removedIds.map((id) => deletePostImage(postId, id)));

      // add images
      let addedImages = [];
      if (newImages.length > 0) {
        const result = await addPostImages(postId, newImages);
        addedImages = result.images || [];
      }

      const finalImages = [...keptImages, ...addedImages];

      setPosts((prevPosts) =>
        prevPosts.map((prevPost) =>
          prevPost.id === postId
            ? {
                ...prevPost,
                content: [editText],
                tags: editTags,
                postImages: finalImages,
                mentionedUsers: updatedMentionedUsers,
              }
            : prevPost,
        ),
      );

      setShowEditModal(false);
    } catch (error) {
      console.error("Error updating post:", error);
    } finally {
      setIsUpdating(false);
    }
  }

  // DELETE POST
  async function handleDeletePost() {
    setIsDeleting(true);
    try {
      const response = await authenticatedFetch(`${BASE_URL}/post/${postId}/`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete post");
      }

      // Update local posts state to remove the deleted post
      setPosts((prevPosts) => prevPosts.filter((post) => post.id !== postId));

      // Close the delete modal
      setShowDeleteModal(false);
    } catch (error) {
      console.error("Error deleting post:", error);
      setIsDeleting(false);
    }
  }

  const handleOptionsClick = () => {
    setShowOptions((prev) => !prev);
  };

  const handleCommentClick = () => {
    setShowComments((prev) => !prev);
  };

  const handleEditClick = () => {
    setEditText(content.join("\n"));
    setEditTags([...tags]);
    setTag("");
    setTagErrorText("");
    setShowEditModal(true);
  };

  // Handle outside click to close edit/delete modal
  useEffect(() => {
    function handleClickOutside(e) {
      if (optionsRef.current && !optionsRef.current.contains(e.target)) {
        setShowOptions(false);
      }
    }
    if (showOptions) {
      document.addEventListener("mousedown", handleClickOutside);
    } else {
      document.removeEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showOptions]);


  // Reset image state each time the edit modal opens so stale edits don't persist across sessions.
  useEffect(() => {
    if (showEditModal) {
      setKeptImages([...postImages]);
      setNewImages([]);
      setEditMentionedUserIds(undefined);
    }
  }, [showEditModal]);

  // REPORT POST
  const handleReportPost = async () => {
    // User should not be able to report their own post
    if (userId === currentUserId) return;

    const reportData = {
      post_id: postId,
    };

    try {
      setIsLoading(true);
      const response = await authenticatedFetch(
        `${BASE_URL}/post/${postId}/report`,
        {
          method: "POST",
          body: JSON.stringify(reportData),
          headers: {
            "Content-type": "application/json",
          },
        },
      );
      const result = await response.json();

      // Set either success or error message
      setReportResponse(result.message);
    } catch (err) {
      console.error(err);
      setReportResponse(err.message || "Something went wrong");
    } finally {
      setIsLoading(false);
    }
  };

  const handleReactionClick = () => {
    setShowReactionPicker((prev) => !prev);
  };

  return (
    <div className={styles.post}>
      <div className={styles.postHeader}>
        <img
          src={
            userImage && !hideAuthorDetails
              ? userImage
              : "/assets/ProfileImage.jpg"
          }
          alt="User profile"
          className={styles.profilePic}
          onClick={() =>
            !hideAuthorDetails && router.push(`/ProfilePage/${userId}`)
          }
          onError={(e) => {
            e.target.onerror = null;
            e.target.src = "/assets/ProfileImage.jpg";
          }}
        />
        <div
          className={styles.postInfo}
          onClick={() =>
            !hideAuthorDetails && router.push(`/ProfilePage/${userId}`)
          }
        >
          <div className={styles.fullName}>
            {hideAuthorDetails ? "Anonymous" : fullName}
            {isVerified && !hideAuthorDetails && (
              <span className={styles.verifiedBadge} title="Verified user">
                ✓
              </span>
            )}
          </div>

          <div className={styles.organizationName}>
            {hideAuthorDetails ? "" : organization}
          </div>

          <div className={styles.date}>
            {date} {anonymous && isMyOwnPost ? "(anonymous)" : null}
          </div>
        </div>
        <div className={styles.moreOptions} onClick={handleOptionsClick}>
          ⋯
        </div>

        {/* Edit Post Modal */}
        {showOptions && (
          <div className={styles.optionsMenu} ref={optionsRef}>
            {isMyOwnPost ? (
              <>
                <button onClick={handleEditClick}>Edit</button>
                <button onClick={() => setShowDeleteModal(true)}>Delete</button>
              </>
            ) : (
              <button
                className={styles.reportText}
                disabled={userId === currentUserId}
                onClick={() => setShowReportModal(true)}
              >
                Report
              </button>
            )}
          </div>
        )}
        {/* Show Edit Modal */}
        {showEditModal && (
          <div
            className={styles.modalOverlay}
            onClick={() => setShowEditModal(false)}
          >
            <div
              className={styles.editModal}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.editModalHeader}>
                <h2 className={styles.editModalTitle}>Edit Post</h2>
                <button
                  className={styles.editCloseButton}
                  onClick={() => setShowEditModal(false)}
                  aria-label="Close"
                >
                  <Icon name="close" size={20} />
                </button>
              </div>

              <div className={styles.editModalBody}>
                <PostMentionInput
                  initialValue={editText}
                  initialMentionedUsers={mentionedUsers}
                  value={editText}
                  onChange={setEditText}
                  onMentionedUserIdsChange={setEditMentionedUserIds}
                  className={styles.editTextArea}
                  placeholder="What's on your mind?"
                  expanded
                />

                {/* Imge Preview in the Edit Post Modal */}
                {/* keptImages: already saved in the database. newImages: selected locally in this session, not yet uploaded. */}
                {(keptImages.length > 0 || newImages.length > 0) && (
                  <div className={styles.editImageGrid}>
                    {keptImages.map((img) => (
                      <div key={img.id} className={styles.editImagePreview}>
                        <img src={img.url} alt="Preview" className={styles.editPreviewImg} />
                        <button
                          className={styles.editRemoveImage}
                          onClick={() => setKeptImages((prev) => prev.filter((e) => e.id !== img.id))}
                          aria-label="Remove image"
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </div>
                    ))}
                    {newImages.map((file, idx) => (
                      <div key={`new-${idx}`} className={styles.editImagePreview}>
                        <img src={URL.createObjectURL(file)} alt="New preview" className={styles.editPreviewImg} />
                        <button
                          className={styles.editRemoveImage}
                          onClick={() => setNewImages((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove image"
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {keptImages.length + newImages.length >= MAX_IMAGES && (
                  <p className={styles.editImageWarning}>
                    You can upload a maximum of {MAX_IMAGES} images per post.
                  </p>
                )}

                {/* Tags */}
                <TagCreationField
                  tag={tag}
                  setTag={setTag}
                  tags={editTags}
                  setTags={setEditTags}
                  tagErrorText={tagErrorText}
                  setTagErrorText={setTagErrorText}
                />
              </div>

              <div className={styles.editModalFooter}>
                <div className={styles.editActions}>
                  <button
                    className={styles.editIconButton}
                    onClick={() =>
                      document.getElementById(`editImg-${postId}`).click()
                    }
                    aria-label="Add image"
                    disabled={keptImages.length + newImages.length >= MAX_IMAGES}
                  >
                    <Icon name="image" size={20} />
                  </button>
                  <input
                    type="file"
                    accept="image/*"
                    id={`editImg-${postId}`}
                    hidden
                    multiple
                    onChange={(e) => {
                      const files = Array.from(e.target.files).filter((f) =>
                        f.type.startsWith("image/")
                      );
                      if (files.length) {
                        setNewImages((prev) => {
                          const remaining = MAX_IMAGES - keptImages.length - prev.length;
                          return [...prev, ...files.slice(0, remaining)];
                        });
                      }
                      e.target.value = "";
                    }}
                  />
                </div>

                <div className={styles.editSubmitRow}>
                  <button
                    className={styles.updateButton}
                    onClick={handleUpdatePost}
                    disabled={isUpdating}
                  >
                    {isUpdating ? "Updating..." : "Update"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Show Delete Modal */}
        {showDeleteModal && (
          <div className={styles.modalOverlay}>
            <div className={styles.confirmModal}>
              <div className={styles.confirmIcon} data-variant="danger">
                <span>!</span>
              </div>
              <h3 className={styles.confirmTitle}>Delete Post</h3>
              <p className={styles.confirmText}>
                Are you sure you want to delete this post? This action cannot be
                undone.
              </p>
              <div className={styles.confirmActions}>
                <button
                  className={styles.cancelButton}
                  onClick={() => setShowDeleteModal(false)}
                  disabled={isDeleting}
                >
                  Cancel
                </button>
                <button
                  className={styles.deleteButton}
                  onClick={handleDeletePost}
                  disabled={isDeleting}
                >
                  {isDeleting ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Show Report Modal */}
        {showReportModal && (
          <div className={styles.modalOverlay}>
            <div className={styles.confirmModal}>
              {isLoading ? (
                <>
                  <div className={styles.confirmIcon} data-variant="warning">
                    <span>...</span>
                  </div>
                  <h3 className={styles.confirmTitle}>Reporting</h3>
                  <p className={styles.confirmText}>
                    Please wait while we process your report.
                  </p>
                </>
              ) : reportResponse ? (
                <>
                  <div className={styles.confirmIcon} data-variant="info">
                    <span>i</span>
                  </div>
                  <h3 className={styles.confirmTitle}>{reportResponse}</h3>
                  <div className={styles.confirmActions}>
                    <button
                      className={styles.cancelButton}
                      onClick={() => {
                        setReportResponse("");
                        setShowReportModal(false);
                      }}
                    >
                      Close
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.confirmIcon} data-variant="warning">
                    <span>!</span>
                  </div>
                  <h3 className={styles.confirmTitle}>Report Post</h3>
                  <p className={styles.confirmText}>
                    Are you sure you want to report this post? Our team will
                    review it.
                  </p>
                  <div className={styles.confirmActions}>
                    <button
                      className={styles.cancelButton}
                      onClick={() => {
                        setReportResponse("");
                        setShowReportModal(false);
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      className={styles.reportButton}
                      onClick={handleReportPost}
                    >
                      Report
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className={styles.postContent}>
        {/* Detected links and hyperlinks it */}
        {content.map((p, i) => (
          <p key={i}>
            {renderPostText(p)}
          </p>
        ))}

        {links.map((link, i) => (
          <a href={link.href} target="_blank" key={i}>
            {link.text}
          </a>
        ))}
        {postImages.length > 0 && (
          <div className={styles.postImagesGrid}>
            {postImages.map((img) => (
              <img
                key={img.id}
                src={img.url}
                alt="Post content"
                className={styles.postImage}
              />
            ))}
          </div>
        )}
      </div>

      {Object.keys(reactions).length > 0 && (
        <div className={styles.reactionsDisplay}>
          {Object.entries(reactions).map(
            ([reactionType, users]) =>
              users.length > 0 && (
                <div key={reactionType} className={styles.reactionGroup}>
                  <span className={styles.reactionEmoji}>
                    {getReactionEmoji(reactionType)}
                  </span>
                  <span className={styles.reactionCount}>{users.length}</span>
                  <div className={styles.reactionTooltip}>
                    {users.map((u) => u.full_name || "Unknown").join(", ")}
                  </div>
                </div>
              ),
          )}
        </div>
      )}

      {/* Post Tags */}
      {tags?.length > 0 && (
        <div className={styles.postFooterTop}>
          {tags.map((tag, index) => (
            <Tag
              key={index}
              removable={false}
              name={tag}
              onClick={onTagClick ? () => onTagClick(tag) : undefined}
              active={activeTagFilters.includes(tag)}
            />
          ))}
        </div>
      )}

      <div className={styles.postFooter}>
        <div className={styles.reactions}>
          <Icon
            name="message"
            className={`${styles.postIcon} ${showComments ? styles.active : ""}`}
            onClick={handleCommentClick}
          />
          <div className={styles.likesComments} onClick={handleCommentClick}>
            {comments?.length} Comment{comments?.length !== 1 ? "s" : ""}
          </div>
          {/* Reaction Picker Wrapper */}
          <div className={styles.reactionWrapper}>
            <button
              className={`${styles.reactionTrigger} ${showReactionPicker ? styles.active : ""}`}
              onClick={handleReactionClick}
              onMouseDown={(e) => e.stopPropagation()}
              title="Add reaction"
            >
              <Icon name="smile" size={20} />
            </button>
            {showReactionPicker && (
              <ReactionPicker
                currentReactions={reactions}
                currentUserId={currentUserId}
                postId={postId}
                BASE_URL={BASE_URL}
                setPosts={setPosts}
                onClose={() => setShowReactionPicker(false)}
              />
            )}
          </div>
        </div>
      </div>

      {/* Inline Comments Section */}
      <InlineComments
        comments={comments}
        currentUserId={currentUserId}
        postId={postId}
        BASE_URL={BASE_URL}
        setPosts={setPosts}
        isExpanded={showComments}
        onToggle={() => setShowComments((prev) => !prev)}
      />
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { formatDistance } from "date-fns";
import { authenticatedFetch } from "@/utils/authHelpers";
import { getStoredUser } from "@/utils/getStoredUser";
import { BASE_URL } from "@/constants/api";
import { createPost } from "@/api/post";
import { fetchAllEvents } from "@/api/event";
import Post from "@/components/Post/Post";
import PostSkeleton from "@/components/PostSkeleton/PostSkeleton";
import EmojiPickerButton from "@/components/EmojiPickerButton/EmojiPickerButton";
import TagCreationField from '@/components/TagCreationField/TagCreationField';
import Tag from "@/components/Tag/Tag";
import ToggleSwitch from "@/components/ToggleSwitch/ToggleSwitch";
import Icon from "@/icons/Icon";
import SortBy from "@/components/SortBy/SortBy";
import { SORT_VALUES } from "@/constants/sort";
import styles from "./NewsfeedPage.module.scss";
import PrivacyModal from '@/components/PrivacyModal/PrivacyModal';

const POSTS_PER_PAGE = 10;
const MAX_POST_LEN = 1000;
const MAX_IMAGES = 10;
const MAX_MENTION_RESULTS = 8;

export default function NewsfeedPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [profileData, setProfileData] = useState(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [members, setMembers] = useState([]);
  const [trendingTags, setTrendingTags] = useState([]);
  const [activeFilters, setActiveFilters] = useState([]);

  // Inline create post state
  const [postText, setPostText] = useState("");
  const [postImages, setPostImages] = useState([]);
  const [postError, setPostError] = useState("");
  const [isPosting, setIsPosting] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const [tag, setTag] = useState("");
  const [tags, setTags] = useState([]);
  const [tagErrorText, setTagErrorText] = useState("");
  const [postAnonymously, setPostAnonymously] = useState(false);
  const [mentionQuery, setMentionQuery] = useState(null);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const postImageRef = useRef(null);
  const textareaRef = useRef(null);
  const mentionRangeRef = useRef(null);
  const loadTrendingTags = async () => {
    try {
      const res = await authenticatedFetch(`${BASE_URL}/post/tags/trending/?limit=10`);
      if (!res.ok) return;
      const data = await res.json();
      setTrendingTags(data.tags || []);
    } catch (err) {
      console.error("Error loading trending tags:", err);
    }
  };

  useEffect(() => {
    async function fetchProfile() {
      try {
        const user = getStoredUser();
        if (!user?.id) {
          localStorage.removeItem("user");
          window.location.href = "/";
          return;
        }

        const response = await authenticatedFetch(`${BASE_URL}/user/${user.id}/`);
        if (!response.ok) {
          localStorage.removeItem("user");
          window.location.href = "/";
          return;
        }

        const data = await response.json();
        setProfileData(data.user);
      } catch (error) {
        console.error("Error fetching profile data:", error);
        localStorage.removeItem("user");
        window.location.href = "/";
      }
    }

    async function loadEvents() {
      try {
        const events = await fetchAllEvents();
        const today = new Date().toISOString().split("T")[0];
        const upcoming = events
          .filter((e) => e.date >= today && e.isEnrolled)
          .sort((a, b) => new Date(a.date) - new Date(b.date))
          .slice(0, 5);
        setUpcomingEvents(upcoming);
      } catch (err) {
        console.error("Error loading events:", err);
      }
    }

    async function loadMembers() {
      try {
        const res = await authenticatedFetch(`${BASE_URL}/user`);
        const data = await res.json();
        setMembers(data.data || []);
      } catch (err) {
        console.error("Error loading members:", err);
      }
    }

    fetchProfile();
    loadEvents();
    loadMembers();
    loadTrendingTags();
  }, []);

  useEffect(() => {
    async function fetchPosts() {
      try {
        setLoading(true);
        const tagsParam = activeFilters.length > 0
          ? `&tags=${encodeURIComponent(activeFilters.join(","))}`
          : "";
        const res = await authenticatedFetch(
          `${BASE_URL}/post/?limit=${POSTS_PER_PAGE}&page=${currentPage}${tagsParam}`
        );
        if (!res.ok) {
          console.error("Failed to fetch posts:", res.status);
          setPosts([]);
          setLoading(false);
          return;
        }

        const data = await res.json();
        if (data.error || !data.posts || !Array.isArray(data.posts)) {
          setPosts([]);
          setLoading(false);
          return;
        }

        const formattedPosts = data.posts
          .filter(p => p && p.id)
          .map(p => ({
            id: p.id,
            userId: p.user?.id || null,
            fullName: p.user?.full_name || "Unknown User",
            organization: p.user?.primary_organization || "",
            userImage: p.user?.profile_image || null,
            date: formatDistance(new Date(p.created_at), new Date(), { addSuffix: true }),
            created_at: p.created_at,
            content: [p.content],
            postImages: p.images || [],
            links: [],
            comments: p.comments || [],
            reactions: p.reactions || {},
            tags: p.tags || [],
            anonymous: !!p.anonymous,
          }));

        setPosts(formattedPosts);
        setTotalPages(data.total_pages || 1);
        setLoading(false);
      } catch (err) {
        console.error("Failed to fetch posts", err);
        setLoading(false);
      }
    }

    if (profileData) {
      fetchPosts();
    }
  }, [profileData, currentPage, refreshTrigger, activeFilters]);

  const toggleFilter = (tagName) => {
    setCurrentPage(1);
    setActiveFilters((prev) =>
      prev.includes(tagName)
        ? prev.filter((t) => t !== tagName)
        : [...prev, tagName]
    );
  };

  const clearAllFilters = () => {
    setActiveFilters([]);
    setCurrentPage(1);
  };

  const handlePreviousPage = () => currentPage > 1 && setCurrentPage(currentPage - 1);
  const handleNextPage = () => currentPage < totalPages && setCurrentPage(currentPage + 1);

  const handleImageSelect = (e) => {
    const files = Array.from(e.target.files);
    const validImages = files.filter(file => file.type.startsWith("image/"));
    if (validImages.length) {
      setPostImages(prev => {
        const remaining = MAX_IMAGES - prev.length;
        return [...prev, ...validImages.slice(0, remaining)];
      });
    }
    e.target.value = "";
  };

  const handleSubmitPost = async () => {
    if (!postText.trim()) {
      setPostError("Post content is required.");
      return;
    }
    if (postText.length > MAX_POST_LEN) {
      setPostError("Post content is over " + MAX_POST_LEN + " characters.");
      return;
    }

    setIsPosting(true);
    try {
      const data = await createPost({ content: postText, images: postImages, tags: tags, anonymous: postAnonymously });
      const newPost = {
        id: data.post.id,
        userId: data.post.user.id,
        fullName: data.post.user.full_name,
        organization: data.post.user.primary_organization,
        userImage: data.post.user.profile_image,
        created_at: data.post.created_at,
        date: formatDistance(new Date(data.post.created_at), new Date(), { addSuffix: true }),
        isVerified: data.post.user.is_verified,
        content: [data.post.content],
        postImages: data.post.images || [],
        tags: data.post.tags || [],
        links: [],
        comments: data.post.comments || [],
        reactions: data.post.reactions || {},
        anonymous: !!data.post.anonymous,
      };

      setPosts((prevPosts) => [newPost, ...prevPosts]);

      if (tags.length > 0) {
        loadTrendingTags();
      }

      setTags([]);
      setTag('');
      setTagErrorText("");
      setPostText("");
      setPostImages([]);
      setPostError("");
      setPostAnonymously(false);
      setIsComposing(false);
      setMentionQuery(null);
      mentionRangeRef.current = null;
    } catch (err) {
      console.error(err);
      setPostError("Failed to create post. Please try again.");
    } finally {
      setIsPosting(false);
    }
  };

  const handleTextareaFocus = () => {
    setIsComposing(true);
  };

  const handleCancelPost = () => {
    setPostText("");
    setPostImages([]);
    setPostError("");
    setTags([]);
    setTag('');
    setTagErrorText('');
    setIsComposing(false);
    setPostAnonymously(false);
    setMentionQuery(null);
    mentionRangeRef.current = null;
  };

  const handleSort = (sortValue) => {
    let tempArray = [...posts];

    switch (sortValue) {
      case SORT_VALUES.NEWEST:
        tempArray.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        break;
      case SORT_VALUES.OLDEST:
        tempArray.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        break;
      case SORT_VALUES.MOST_REACTIONS:
        tempArray.sort((a, b) => totalReactions(b) - totalReactions(a));
        break;
      case SORT_VALUES.LEAST_REACTIONS:
        tempArray.sort((a, b) => totalReactions(a) - totalReactions(b));
        break;
      case SORT_VALUES.MOST_COMMENTS:
        tempArray.sort((a, b) => b.comments.length - a.comments.length);
        break;
      case SORT_VALUES.LEAST_COMMENTS:
        tempArray.sort((a, b) => a.comments.length - b.comments.length);
    }
    setPosts(tempArray);
  }

  function totalReactions(post) {
    const reactions = post.reactions;
    return Object.values(reactions).reduce(
      (sum, reaction) => sum + (Array.isArray(reaction) ? reaction.length : 0),
      0
    );
  }

  const mentionResults = mentionQuery === null
    ? []
    : members
      .filter((member) => {
        if (!member?.full_name) return false;
        return mentionQuery
          ? member.full_name.toLowerCase().includes(mentionQuery.trim().toLowerCase())
          : true;
      })
      .slice(0, MAX_MENTION_RESULTS);

  function handleTextChange(e) {
    const text = e.target.value;
    const cursor = e.target.selectionStart;
    const beforeCursor = text.slice(0, cursor);
    const match = beforeCursor.match(/(?:^|\s)@([^\n@]*)$/);
    const query = match?.[1];

    setPostText(text);
    setActiveMentionIndex(0);

    if (query === undefined || query.startsWith(" ")) {
      mentionRangeRef.current = null;
      setMentionQuery(null);
      return;
    }

    mentionRangeRef.current = {
      start: cursor - query.length - 1,
      end: cursor,
    };
    setMentionQuery(query.trim());
  }

  function handleMentionSelect(member) {
    const mentionRange = mentionRangeRef.current;
    const textarea = textareaRef.current;
    if (!mentionRange || !textarea) return;

    const mentionText = `@${member.full_name}`;
    const nextText =
      postText.slice(0, mentionRange.start) +
      mentionText +
      " " +
      postText.slice(mentionRange.end);
    const nextCursor = mentionRange.start + mentionText.length + 1;

    setPostText(nextText);
    mentionRangeRef.current = null;
    setMentionQuery(null);
    setActiveMentionIndex(0);

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  }

  function handlePostTextKeyDown(e) {
    if (mentionQuery === null || mentionResults.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveMentionIndex((index) => (index + 1) % mentionResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveMentionIndex(
        (index) => (index - 1 + mentionResults.length) % mentionResults.length,
      );
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleMentionSelect(mentionResults[activeMentionIndex]);
    } else if (e.key === "Escape") {
      setMentionQuery(null);
      mentionRangeRef.current = null;
    }
  }

  return (
    <div className={styles.newsfeed}>
      {/* Main Feed Section */}
      <div className={styles.feedSection}>
        {/* Inline Create Post Card */}
        <div className={styles.createPostCard}>
          <div className={styles.createPostTop}>
            <img
              src={profileData?.profile_image || '/assets/ProfileImage.jpg'}
              alt="Your avatar"
              className={styles.createPostAvatar}
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = '/assets/ProfileImage.jpg';
              }}
            />
            <div className={styles.createPostInputWrapper}>
              <textarea
                ref={textareaRef}
                className={`${styles.createPostInput} ${postText.length > MAX_POST_LEN ? styles.createPostInputError : ""}`}
                placeholder="What's on your mind?"
                value={postText}
                onChange={handleTextChange}
                onKeyDown={handlePostTextKeyDown}
                onFocus={handleTextareaFocus}
                onBlur={() => {
                  setMentionQuery(null);
                  mentionRangeRef.current = null;
                }}
                rows={isComposing ? 3 : 1}
                aria-autocomplete="list"
                aria-expanded={mentionQuery !== null && mentionResults.length > 0}
                aria-controls="post-mention-suggestions"
              />
              {mentionQuery !== null && mentionResults.length > 0 && (
                <ul
                  id="post-mention-suggestions"
                  className={styles.postMentionSuggestions}
                  role="listbox"
                  aria-label="People to mention"
                >
                  {mentionResults.map((member, index) => (
                    <li key={member.id}>
                      <button
                        type="button"
                        className={`${styles.postMentionOption} ${index === activeMentionIndex ? styles.postMentionOptionActive : ""}`}
                        role="option"
                        aria-selected={index === activeMentionIndex}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => handleMentionSelect(member)}
                      >
                        <img
                          src={member.profile_image || "/assets/ProfileImage.jpg"}
                          alt=""
                          className={styles.postMentionAvatar}
                          onError={(event) => {
                            event.currentTarget.onerror = null;
                            event.currentTarget.src = "/assets/ProfileImage.jpg";
                          }}
                        />
                        <span>{member.full_name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Image Previews */}
          {postImages.length > 0 && (
            <div className={styles.imagePreviewRow}>
              {postImages.map((img, idx) => (
                <div key={idx} className={styles.imagePreviewContainer}>
                  <img
                    src={URL.createObjectURL(img)}
                    alt={`preview-${idx}`}
                    className={styles.previewImage}
                  />
                  <button
                    className={styles.removeImageButton}
                    onClick={() => setPostImages(prev => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove image"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {postImages.length >= MAX_IMAGES && (
            <p className={styles.postErrorMessage}>You can upload a maximum of {MAX_IMAGES} images per post.</p>
          )}

          {postError && <p className={styles.postErrorMessage}>{postError}</p>}

          {/* Tags — only shown when composing */}
          {isComposing && (
            <TagCreationField
              tag={tag}
              setTag={setTag}
              tags={tags}
              setTags={setTags}
              tagErrorText={tagErrorText}
              setTagErrorText={setTagErrorText}
            />
          )}

          {/* Action Bar */}
          <div className={styles.createPostActions}>
            <div className={styles.createPostToolbar}>
              <EmojiPickerButton onSelect={(emoji) => setPostText(prev => prev + emoji)} placement="bottom" />
              <button
                className={styles.toolbarButton}
                onClick={() => postImageRef.current.click()}
                aria-label="Add image"
                disabled={postImages.length >= MAX_IMAGES}
              >
                <Icon name="image" size={20} />
              </button>
              <input
                ref={postImageRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleImageSelect}
              />
              <ToggleSwitch
                checked={postAnonymously}
                onChange={() => setPostAnonymously(!postAnonymously)}
                label="Keep me anonymous"
                aria-label={postAnonymously ? "Post as yourself" : "Post anonymously"}
              />
            </div>

            <div className={styles.createPostSubmit}>
              {(isComposing || postText.length > 0) && (
                <span className={postText.length > MAX_POST_LEN ? styles.charCountError : styles.charCount}>
                  {postText.length}/{MAX_POST_LEN}
                </span>
              )}
              {isComposing && (
                <button className={styles.cancelBtn} onClick={handleCancelPost}>
                  Cancel
                </button>
              )}
              <button
                className={styles.postBtn}
                onClick={handleSubmitPost}
                disabled={isPosting || !postText.trim()}
              >
                {isPosting ? "Posting..." : "Post"}
              </button>
            </div>
          </div>
        </div>

        <SortBy onSelect={handleSort} />

        {/* Active Filter Bar */}
        {activeFilters.length > 0 && (
          <div className={styles.filterBar}>
            <span className={styles.filterLabel}>Filtered by:</span>
            <div className={styles.filterTags}>
              {activeFilters.map((f) => (
                <Tag
                  key={f}
                  name={f}
                  active
                  removable
                  onRemove={() => toggleFilter(f)}
                />
              ))}
            </div>
            <button className={styles.clearFilters} onClick={clearAllFilters}>
              Clear all
            </button>
          </div>
        )}

        {/* Posts Feed */}
        {loading ? (
          <PostSkeleton count={3} />
        ) : posts.length === 0 ? (
          <div className={styles.emptyFeed}>
            <Icon name="newsFeed" size={48} />
            <h3>{activeFilters.length > 0 ? "No posts match these tags" : "No posts yet"}</h3>
            <p>
              {activeFilters.length > 0
                ? "Try removing some filters or be the first to post with these tags."
                : "Be the first to share something with the community!"}
            </p>
            {activeFilters.length > 0 && (
              <button className={styles.clearFiltersEmpty} onClick={clearAllFilters}>
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className={styles.postsList}>
            {posts.map(post => (
              <Post
                key={post.id}
                fullName={post.fullName}
                organization={post.organization}
                date={post.date}
                content={post.content}
                isVerified={post.isVerified}
                postImages={post.postImages}
                links={post.links}
                comments={post.comments}
                reactions={post.reactions}
                userId={post.userId}
                currentUserId={profileData?.id}
                userImage={post.userImage}
                tags={post.tags}
                postId={post.id}
                setPosts={setPosts}
                onTagClick={toggleFilter}
                activeTagFilters={activeFilters}
                anonymous={post.anonymous}
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className={styles.pagination}>
            <button
              className={styles.paginationBtn}
              disabled={currentPage === 1}
              onClick={handlePreviousPage}
            >
              <Icon name="arrowleft" size={16} />
              Previous
            </button>
            <span className={styles.pageInfo}>
              Page {currentPage} of {totalPages}
            </span>
            <button
              className={styles.paginationBtn}
              disabled={currentPage === totalPages}
              onClick={handleNextPage}
            >
              Next
              <Icon name="chevronRight" size={16} />
            </button>
          </div>
        )}

        {/* Privacy Notice Footer */}
        <div className={styles.privacyFooter}>
          <button
            className={styles.privacyLink}
            onClick={() => setShowPrivacyModal(true)}
          >
            Privacy Notice
          </button>
        </div>
      </div >

      {/* Privacy Modal */}
      {
        showPrivacyModal && (
          <PrivacyModal onClose={() => setShowPrivacyModal(false)} />
        )
      }

      {/* Sidebar Section */}
      <aside className={styles.sidebar}>
        {/* Upcoming Events Widget */}
        <div className={styles.widget}>
          <h2 className={styles.widgetTitle}>My Upcoming Events</h2>
          {upcomingEvents.length > 0 ? (
            <div className={styles.eventsList}>
              {upcomingEvents.map(event => {
                const date = new Date(event.date + "T00:00:00");
                const month = date.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
                const day = date.getDate();
                return (
                  <div
                    key={event.id}
                    className={styles.eventCard}
                    onClick={() => router.push("/EventsPage")}
                    role="button"
                    tabIndex={0}
                  >
                    <div className={styles.eventDate}>
                      <span className={styles.eventMonth}>{month}</span>
                      <span className={styles.eventDay}>{day}</span>
                    </div>
                    <div className={styles.eventInfo}>
                      <p className={styles.eventTitle}>{event.title}</p>
                      <span className={styles.eventTime}>{event.time}</span>
                    </div>
                    <div className={styles.eventArrow}>
                      <Icon name="chevronRight" size={20} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className={styles.emptyWidget}>No upcoming events</p>
          )}
          <button className={styles.viewAllBtn} onClick={() => router.push("/EventsPage")}>
            View All Events
          </button>
        </div>

        {/* Trending Tags Widget */}
        {trendingTags.length > 0 && (
          <div className={styles.widget}>
            <h2 className={styles.widgetTitle}>Trending Topics</h2>
            <div className={styles.trendingTagsList}>
              {trendingTags.map(({ name, count }) => (
                <button
                  key={name}
                  className={`${styles.trendingTagItem} ${activeFilters.includes(name) ? styles.trendingTagActive : ''}`}
                  onClick={() => toggleFilter(name)}
                >
                  <span className={styles.trendingTagName}>{name}</span>
                  <span className={styles.trendingCount}>{count} {count === 1 ? 'post' : 'posts'}</span>
                </button>
              ))}
            </div>
            {activeFilters.length > 0 && (
              <button className={styles.viewAllBtn} onClick={clearAllFilters}>
                Clear filters
              </button>
            )}
          </div>
        )}

        {/* Community Members Widget */}
        <div className={styles.widget}>
          <h2 className={styles.widgetTitle}>Community</h2>
          <p className={styles.memberCount}>
            <Icon name="members" size={16} />
            <strong>{members.length}</strong> members
          </p>
          {members.length > 0 && (
            <div className={styles.memberAvatars}>
              {members.slice(0, 6).map((member) => (
                <img
                  key={member.id}
                  src={member.profile_image || "/assets/ProfileImage.jpg"}
                  alt={member.full_name}
                  className={styles.memberAvatar}
                  title={member.full_name}
                  onClick={() => router.push(`/ProfilePage/${member.id}`)}
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = "/assets/ProfileImage.jpg";
                  }}
                />
              ))}
              {members.length > 6 && (
                <span className={styles.memberMore}>+{members.length - 6}</span>
              )}
            </div>
          )}
          <button className={styles.viewAllBtn} onClick={() => router.push("/MembersPage")}>
            View All Members
          </button>
        </div>
      </aside>
    </div >
  );
}

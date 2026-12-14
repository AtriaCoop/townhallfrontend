import { useRouter } from "next/router";
import { useState, useEffect, useRef } from "react";
import { formatDistanceToNow } from "date-fns";
import { authenticatedFetch } from "@/utils/authHelpers";
import SocialLinks from "@/components/SocialLinks/SocialLinks";
import Tag from "@/components/Tag/Tag";
import { parseTagString } from "@/components/TagifyInput/TagifyInput";
import styles from "./ProfilePage.module.scss";

export default function ProfilePage() {
  const router = useRouter();
  const { id } = router.query;
  const BASE_URL = process.env.NEXT_PUBLIC_API_BASE || "";

  const [profileData, setProfileData] = useState(null);
  const [isCurrentUser, setIsCurrentUser] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [profileTags, setProfileTags] = useState([]);

  useEffect(() => {
    if (!router.isReady) return;

    const user = JSON.parse(localStorage.getItem("user"));
    if (user?.id?.toString() === id?.toString()) {
      setIsCurrentUser(true);
    }

    async function fetchProfile() {
      try {
        const response = await authenticatedFetch(`${BASE_URL}/user/${id}/`);
        const data = await response.json();
        setProfileData(data.user);
      } catch (error) {
        console.error("Error fetching profile data:", error);
      }
    }

    async function fetchProfileTags() {
        try {
            const response = await authenticatedFetch(
                `${BASE_URL}/tags/?user_id=${id}`
            );

            if (!response.ok) {
                throw new Error("Failed to fetch user tags");
            }

            const data = await response.json();
            setProfileTags(data);
        } catch (error) {
            console.error("Error fetching profile tags:", error);
        }
    }    

    fetchProfile();
    fetchProfileTags();

    try {
      const queued = sessionStorage.getItem("toastAfterNav");
      if (queued) {
        const parsed = JSON.parse(queued);
        setToast(parsed);
        sessionStorage.removeItem("toastAfterNav");
      }
    } catch (e) {
      // no-op
    }
  }, [id, router.isReady, BASE_URL]);

  useEffect(() => {
    if (!toast) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 6000);
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [toast]);

  if (!profileData) return null;

  const skillsInterestsTags = parseTagString(profileData.skills_interests);

  return (
    <div className={styles.profilePage}>
      {/* Toast Notification */}
      {toast && (
        <div
          className={`${styles.toast} ${
            toast.type === "success" ? styles.toastSuccess : styles.toastError
          }`}
          role="status"
          aria-live="assertive"
        >
          {toast.message}
        </div>
      )}
      {/* Cover Image Section */}
      <div className={styles.coverSection}>
        <div className={styles.coverImage}>
          {profileData.profile_header ? (
            <img
              src={profileData.profile_header}
              alt="Profile banner"
              className={styles.coverBannerImg}
              onError={(e) => {
                e.target.onerror = null;
                e.target.style.display = "none";
              }}
            />
          ) : (
            <>
              <div className={styles.coverOverlay} />
              <div className={styles.coverIllustration}>
                <svg viewBox="0 0 200 100" className={styles.silhouettes}>
                  <circle cx="50" cy="40" r="15" fill="currentColor" opacity="0.3" />
                  <path d="M35 100 Q50 60 65 100" fill="currentColor" opacity="0.3" />
                  <circle cx="100" cy="35" r="18" fill="currentColor" opacity="0.4" />
                  <path d="M80 100 Q100 55 120 100" fill="currentColor" opacity="0.4" />
                  <circle cx="150" cy="40" r="15" fill="currentColor" opacity="0.3" />
                  <path d="M135 100 Q150 60 165 100" fill="currentColor" opacity="0.3" />
                </svg>
              </div>
            </>
          )}
        </div>

        {/* Profile Avatar */}
        <div className={styles.avatarWrapper}>
          <img
            src={profileData.profile_image || "/assets/ProfileImage.jpg"}
            alt={profileData.full_name}
            className={styles.avatar}
            onClick={() => setShowImageModal(true)}
            style={{ cursor: "pointer" }}
            onError={(e) => {
              e.target.onerror = null;
              e.target.src = "/assets/ProfileImage.jpg";
            }}
          />
        </div>

        {/* Name and Action Buttons */}
        <div className={styles.profileHeader}>
          <div className={styles.nameRow}>
            <h1 className={styles.name}>{profileData.full_name}
              {profileData.is_verified && (
                <span className={styles.verifiedBadge} title="Verified user">
                  ✓
                </span>
              )}
            </h1>
            {profileData.pronouns && (
              <div className={styles.pronouns}>{profileData.pronouns}</div>
            )}
          </div>
          <div className={styles.profileActions}>
            {isCurrentUser ? (
              <button
                onClick={() => router.push("/EditProfilePage")}
                className={styles.editButton}
              >
                Edit Profile
              </button>
            ) : (
              profileData.allow_dms !== false && (
                <button
                  onClick={async () => {
                    const userData = JSON.parse(localStorage.getItem("user") || "{}");
                    const currentUserId = Number(userData.id);
                    try {
                      const res = await authenticatedFetch(`${BASE_URL}/chats/`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          name: `chat-${currentUserId}-${id}`,
                          participants: [currentUserId, Number(id)],
                        }),
                      });
                      if (!res.ok) return;
                      router.push(`/DirectMessagesPage?chatWith=${id}`);
                    } catch (err) {
                      console.error("Failed to start chat:", err);
                    }
                  }}
                  className={styles.messageButton}
                >
                  Message
                </button>
              )
            )}
          </div>

        </div>
      </div>
      {/* Content Cards */}
      <div className={styles.contentGrid}>
        {/* Basic Information Card */}
        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Basic Information</h2>
          <div className={styles.infoList}>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Name:</span>
              <span className={styles.infoValue}>{profileData.full_name}</span>
            </div>
            {(isCurrentUser || profileData.show_email !== false) && (
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Email:</span>
                <span className={styles.infoValue}>{profileData.email}</span>
              </div>
            )}
            {profileData.title && (
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Title:</span>
                <span className={styles.infoValue}>{profileData.title}</span>
              </div>
            )}

            {(profileData.primary_organization || profileData.other_organizations) && (
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Organization:</span>
              <span className={styles.infoValue}>
                {profileData.primary_organization}
                {profileData.primary_organization && profileData.other_organizations && ", "}
                {profileData.other_organizations}
              </span>
            </div>
          )}

            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Joined:</span>
              <span className={styles.infoValue}>
                {formatDistanceToNow(new Date(profileData.date_joined), {
                  addSuffix: true,
                })}
              </span>
            </div>
          </div>
        </div>

        {/* Details Card */}
        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Details</h2>

          {/* About Section */}
          {profileData.about_me && (
            <div className={styles.detailSection}>
              <h3 className={styles.detailLabel}>About</h3>
              <p className={styles.detailContent}>{profileData.about_me}</p>
            </div>
          )}


          {/* Skills & Interests */}
          <div className={styles.detailSection}>
              <h3 className={styles.detailLabel}>Skills & Interests</h3>

              {profileTags.length > 0 ? (
                  <div className={styles.tagList} aria-label="Skills and interests">
                      {profileTags.map((tag) => (
                          <Tag
                              key={tag.id}
                              name={tag.name}
                              removable={false}
                          />
                      ))}
                  </div>
              ) : (
                  <p className={styles.detailContent}>
                      No skills added yet.
                  </p>
              )}
          </div>


          {/* Networks */}
          {profileData.other_networks && (
            <div className={styles.detailSection}>
              <h3 className={styles.detailLabel}>Other Networks</h3>
              <p className={styles.detailContent}>{profileData.other_networks}</p>
            </div>
          )}
        </div>

        {/* Social Links Card */}
        {(profileData.linkedin_url ||
          profileData.x_url ||
          profileData.facebook_url ||
          profileData.instagram_url ||
          profileData.bluesky_url) && (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>Social Links</h2>
            <SocialLinks
              socialLinks={{
                linkedin_url: profileData.linkedin_url,
                x_url: profileData.x_url,
                facebook_url: profileData.facebook_url,
                instagram_url: profileData.instagram_url,
                bluesky_url: profileData.bluesky_url,
              }}
            />
          </div>
        )}

      </div>

      {/* Image Modal */}
      {showImageModal && (
        <div
          className={styles.imageModalOverlay}
          onClick={() => setShowImageModal(false)}
        >
          <div className={styles.imageModalContent} onClick={(e) => e.stopPropagation()}>
            <button
              className={styles.closeButton}
              onClick={() => setShowImageModal(false)}
              aria-label="Close"
            >
              ×
            </button>
            <img
              src={profileData.profile_image || "/assets/ProfileImage.jpg"}
              alt={profileData.full_name}
              className={styles.enlargedImage}
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = "/assets/ProfileImage.jpg";
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

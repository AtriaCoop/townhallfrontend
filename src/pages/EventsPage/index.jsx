import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/router";
import Icon from "@/icons/Icon";
import { fetchAllEvents, createEvent, createEventPost, updateEventPost, participateInEvent, unenrollFromEvent, updateEvent, deleteEvent } from "@/api/event";
import { getStoredUser } from "@/utils/getStoredUser";
import { authenticatedFetch } from "@/utils/authHelpers";
import { BASE_URL } from "@/constants/api";
import { EVENT_START_TIME_REGEX } from "@/constants/events";
import styles from "./EventsPage.module.scss";
import {EVENT_ICONS} from "@/icons/Icon";
import {RSVP_COPY} from "@/constants/eventCopy";

export default function EventsPage() {
  const router = useRouter();

  const [events, setEvents] = useState([]);
  const [searchEvent, setSearchEvent] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("upcoming");
  const [showCalendarView, setShowCalendarView] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCreateSuccess, setShowCreateSuccess] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [eventPostEvent, setEventPostEvent] = useState(null);
  const [eventPostStep, setEventPostStep] = useState(null);
  const [eventPostContent, setEventPostContent] = useState("");
  const [eventPostError, setEventPostError] = useState("");
  const [isSavingEventPost, setIsSavingEventPost] = useState(false);
  const [newEvent, setNewEvent] = useState({
    title: "",
    description: "",
    date: "",
    time: "",
    location: "",
  });
  const [createError, setCreateError] = useState("");

  // Edit modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editEventId, setEditEventId] = useState(null);
  const [editEvent, setEditEvent] = useState({
    title: "",
    description: "",
    date: "",
    time: "",
    location: "",
  });
  const [editError, setEditError] = useState("");

  // Delete confirmation state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  
  // Toast state
  const [toast, setToast] = useState(null);
  const ToastIcon = toast?.type === "error" ? EVENT_ICONS.error : EVENT_ICONS.success;
  const [pendingEventId, setPendingEventId] = useState(null);
  const toastTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  const showToast = (message, type = "success") => {
    clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  };

  const createEventPostDraft = (event) => {
    const description = event.description?.trim();
    return [
      `Join us for ${event.title}!`,
      description,
      `Date: ${formatFullDate(event.date)}\nTime: ${event.time}\nLocation: ${event.location}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  };

  const getCurrentEventPostContent = (event = eventPostEvent) =>
    event?.isNew || event?.isEditing ? createEventPostDraft(event) : eventPostContent;

  const getEventPayload = (event) => ({
    title: event.title,
    description: event.description,
    date: event.date,
    time: event.time,
    location: event.location,
  });

  const openEventPostPrompt = (event) => {
    setEventPostEvent(event);
    setEventPostContent(createEventPostDraft(event));
    setEventPostError("");
    setEventPostStep("prompt");
    setSelectedEvent(null);
  };

  const closeEventPost = () => {
    if (isSavingEventPost) return;
    if (eventPostEvent?.isNew && !eventPostEvent.eventCreated) {
      setNewEvent({ title: "", description: "", date: "", time: "", location: "" });
    } else if (eventPostEvent?.isNew && eventPostEvent.eventCreated) {
      showToast("Event created. You can create its post from the event details.");
    } else if (eventPostEvent?.isEditing && eventPostEvent.eventUpdated) {
      showToast("Event updated. You can update its post from the event details.");
    }
    setEventPostStep(null);
    setEventPostEvent(null);
    setEventPostError("");
  };

  useEffect(() => {
    if (!eventPostStep || isSavingEventPost) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeEventPost();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [eventPostStep, isSavingEventPost, eventPostEvent]);


  useEffect(() => {
    async function loadData() {
      try {
        const eventsData = await fetchAllEvents();
        setEvents(eventsData);
      } catch (err) {
        console.error("Error loading events:", err);
      } finally {
        setIsLoading(false);
      }

      try {
        const user = getStoredUser();
        if (user?.id) {
          setCurrentUserId(user.id);
          const response = await authenticatedFetch(`${BASE_URL}/user/${user.id}/`);
          if (response.ok) {
            const data = await response.json();
            setIsStaff(data.user?.is_staff || false);
          }
        }
      } catch (err) {
        console.error("Error fetching user:", err);
      }
    }
    loadData();
  }, []);

  // Helpers
  const isPastEvent = (dateString) => {
    const eventDate = new Date(dateString + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return eventDate < today;
  };

  const isEventAdmin = (event) => {
    return currentUserId && String(event.admin?.id) === String(currentUserId);
  };

  const getEventStartMinutes = (time) => {
    const match = time?.match(EVENT_START_TIME_REGEX);
    if (!match) return Number.MAX_SAFE_INTEGER;

    let hours = Number(match[1]);
    const minutes = Number(match[2] || 0);
    const period = match[3]?.toUpperCase();

    if (minutes > 59 || (period && (hours < 1 || hours > 12)) || (!period && hours > 23)) {
      return Number.MAX_SAFE_INTEGER;
    }
    if (period) hours = (hours % 12) + (period === "PM" ? 12 : 0);

    return hours * 60 + minutes;
  };

  const compareEventDateTime = (a, b, dateDirection = 1) => {
    const dateDifference = (new Date(a.date) - new Date(b.date)) * dateDirection;
    return dateDifference || getEventStartMinutes(a.time) - getEventStartMinutes(b.time);
  };

  const getDateBadge = (dateString) => {
    const eventDate = new Date(dateString + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const weekEnd = new Date(today);
    weekEnd.setDate(weekEnd.getDate() + 7);

    if (eventDate.getTime() === today.getTime()) return { label: "Today", type: "today" };
    if (eventDate.getTime() === tomorrow.getTime()) return { label: "Tomorrow", type: "tomorrow" };
    if (eventDate > today && eventDate < weekEnd) return { label: "This Week", type: "thisWeek" };
    if (eventDate < today) return null;
    return null;
  };

  const getTodayDateString = () => {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${today.getFullYear()}-${month}-${day}`;
};

  const formatFullDate = (dateString) => {
    const date = new Date(dateString + "T00:00:00");
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString + "T00:00:00");
    return {
      month: date.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
      day: date.getDate(),
    };
  };

  const filteredEvents = events.filter((event) =>
    event.title.toLowerCase().includes(searchEvent.toLowerCase())
  );

  const displayedEvents = (() => {
    switch (activeTab) {
      case "upcoming":
        return filteredEvents
          .filter((event) => !isPastEvent(event.date))
          .sort((a, b) => compareEventDateTime(a, b));
      case "my":
        return filteredEvents
          .filter((event) => isEventAdmin(event) && !isPastEvent(event.date))
          .sort((a, b) => compareEventDateTime(a, b));
      case "past":
        return filteredEvents
          .filter((event) => isPastEvent(event.date))
          .sort((a, b) => compareEventDateTime(a, b, -1));
      default:
        return filteredEvents;
    }
  })();

  // Calendar helpers
  const getDaysInMonth = (date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    return { daysInMonth: lastDay.getDate(), startingDayOfWeek: firstDay.getDay() };
  };

  const getEventsForDate = (date) => {
    const dateString = date.toISOString().split("T")[0];
    return displayedEvents.filter((event) => event.date === dateString);
  };

  const navigateMonth = (direction) => {
    setCurrentMonth((prev) => {
      const newDate = new Date(prev);
      newDate.setMonth(newDate.getMonth() + direction);
      return newDate;
    });
  };

  const formatMonthYear = (date) => {
    return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };

  // Handlers
  const handleParticipate = async (eventId) => {
    if (pendingEventId) return;
    const title = events.find((e) => e.id === eventId)?.title || "this event";
    setPendingEventId(eventId);
    try {
      const updatedEvent = await participateInEvent(eventId);
      setEvents((prev) =>
        prev.map((event) => (event.id === eventId ? { ...event, ...updatedEvent } : event))
      );
      showToast(RSVP_COPY.toastJoined(title));
    } catch (err) {
      console.error("Error participating:", err);
      showToast(RSVP_COPY.toastError, "error");
    } finally {
      setPendingEventId(null);
    }
  };

  const handleUnenroll = async (eventId) => {
    if (pendingEventId) return;
    const title = events.find((e) => e.id === eventId)?.title || "this event";
    setPendingEventId(eventId);
    try {
      const updatedEvent = await unenrollFromEvent(eventId);
      setEvents((prev) =>
        prev.map((event) => (event.id === eventId ? { ...event, ...updatedEvent } : event))
      );
      showToast(RSVP_COPY.toastLeft(title));
    } catch (err) {
      console.error("Error unenrolling:", err);
      showToast(RSVP_COPY.toastError, "error");
    } finally {
      setPendingEventId(null);
    }
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    setCreateError("");

    if (newEvent.date < getTodayDateString()) {
      setCreateError("You cannot create an event in the past.");
      return;
    }

    if (!newEvent.title || !newEvent.date || !newEvent.time || !newEvent.location) {
      setCreateError("Please fill in all required fields.");
      return;
    }

    setShowCreateModal(false);
    openEventPostPrompt({ ...newEvent, isNew: true, eventCreated: false });
  };

  const handleCreateEventWithoutPost = async () => {
    if ((!eventPostEvent?.isNew && !eventPostEvent?.isEditing) || isSavingEventPost) return;

    setEventPostError("");
    setIsSavingEventPost(true);
    try {
      if (eventPostEvent.isNew) {
        const created = await createEvent(getEventPayload(eventPostEvent));
        setEvents((prev) => [...prev, created]);
        setShowCreateSuccess(true);
      } else {
        const updated = await updateEvent(eventPostEvent.id, getEventPayload(eventPostEvent));
        setEvents((prev) =>
          prev.map((event) => (event.id === eventPostEvent.id ? { ...event, ...updated } : event))
        );
        showToast("Event updated.");
      }
      setEventPostStep(null);
      setEventPostEvent(null);
      if (eventPostEvent.isNew) {
        setNewEvent({ title: "", description: "", date: "", time: "", location: "" });
      }
    } catch (err) {
      setEventPostError(
        eventPostEvent.isNew
          ? err.message || "Failed to create event."
          : err.message || "Failed to update event."
      );
    } finally {
      setIsSavingEventPost(false);
    }
  };

  const handleSaveEventPost = async (e) => {
    e.preventDefault();
    if (!eventPostEvent || isSavingEventPost) return;

    const content = getCurrentEventPostContent().trim();
    if (!content) {
      setEventPostError("Post content is required.");
      return;
    }
    if (content.length > 1000) {
      setEventPostError("Post content must be 1,000 characters or fewer.");
      return;
    }

    setEventPostError("");
    setIsSavingEventPost(true);
    let eventForPost = eventPostEvent;
    try {
      if (eventForPost.isNew && !eventForPost.eventCreated) {
        const created = await createEvent(getEventPayload(eventForPost));
        eventForPost = { ...created, isNew: true, eventCreated: true };
        setEvents((prev) => [...prev, created]);
        setEventPostEvent(eventForPost);
      } else if (eventForPost.isNew) {
        const updated = await updateEvent(eventForPost.id, getEventPayload(eventForPost));
        eventForPost = { ...updated, isNew: true, eventCreated: true };
        setEvents((prev) =>
          prev.map((event) => (event.id === eventForPost.id ? { ...event, ...updated } : event))
        );
        setEventPostEvent(eventForPost);
      } else if (eventForPost.isEditing && !eventForPost.eventUpdated) {
        const updated = await updateEvent(eventForPost.id, getEventPayload(eventForPost));
        eventForPost = { ...eventForPost, ...updated, isEditing: true, eventUpdated: true };
        setEvents((prev) =>
          prev.map((event) => (event.id === eventForPost.id ? { ...event, ...updated } : event))
        );
        setEventPostEvent(eventForPost);
      }

      const updatedEvent = eventForPost.hasPost
        ? await updateEventPost(eventForPost.id, content)
        : await createEventPost(eventForPost.id, content);
      setEvents((prev) =>
        prev.map((event) => (event.id === eventForPost.id ? { ...event, ...updatedEvent } : event))
      );
      setEventPostStep(null);
      setEventPostEvent(null);
      if (eventForPost.isNew) {
        setNewEvent({ title: "", description: "", date: "", time: "", location: "" });
        setShowCreateSuccess(true);
      } else {
        showToast(
          eventForPost.isEditing
            ? "Event and post updated."
            : eventForPost.hasPost
              ? "Event post updated."
              : "Event post created."
        );
      }
    } catch (err) {
      setEventPostError(
        ((eventForPost.isNew && eventForPost.eventCreated) ||
          (eventForPost.isEditing && eventForPost.eventUpdated))
          ? `The event was ${eventForPost.isNew ? "created" : "updated"}, but its post could not be saved: ${err.message || "Please try again."}`
          : err.message || "Failed to save event post."
      );
    } finally {
      setIsSavingEventPost(false);
    }
  };

  const updateEventPostDetail = (field, value) => {
    if (!eventPostEvent?.isNew && !eventPostEvent?.isEditing) return;
    const updatedEvent = {
      ...eventPostEvent,
      [field]: value,
      ...(eventPostEvent.isEditing ? { eventUpdated: false } : {}),
    };
    setEventPostEvent(updatedEvent);
  };

  const openEditModal = (event) => {
    setEditEventId(event.id);
    setEditEvent({
      title: event.title,
      description: event.description || "",
      date: event.date,
      time: event.time,
      location: event.location,
    });
    setEditError("");
    setShowEditModal(true);
    setSelectedEvent(null);
  };

  const handleUpdateEvent = async (e) => {
    e.preventDefault();
    setEditError("");

    if (!editEvent.title || !editEvent.date || !editEvent.time || !editEvent.location) {
      setEditError("Please fill in all required fields.");
      return;
    }

    const currentEvent = events.find((event) => event.id === editEventId);
    if (!currentEvent) {
      setEditError("The event could not be found. Please refresh and try again.");
      return;
    }

    setShowEditModal(false);
    setEditEventId(null);
    openEventPostPrompt({
      ...currentEvent,
      ...editEvent,
      isEditing: true,
      eventUpdated: false,
    });
  };

  const openDeleteConfirm = (eventId) => {
    setDeleteTargetId(eventId);
    setShowDeleteConfirm(true);
    setSelectedEvent(null);
  };

  const handleDeleteEvent = async () => {
    try {
      await deleteEvent(deleteTargetId);
      setEvents((prev) => prev.filter((event) => event.id !== deleteTargetId));
      setShowDeleteConfirm(false);
      setDeleteTargetId(null);
    } catch (err) {
      console.error("Error deleting event:", err);
    }
  };

  // Render helpers
  const renderCalendar = () => {
    const { daysInMonth, startingDayOfWeek } = getDaysInMonth(currentMonth);
    const days = [];
    const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    for (let i = 0; i < startingDayOfWeek; i++) {
      days.push(<div key={`empty-${i}`} className={styles.calendarDayEmpty} />);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
      const dayEvents = getEventsForDate(date);
      const isToday = new Date().toDateString() === date.toDateString();

      days.push(
        <div key={day} className={`${styles.calendarDay} ${isToday ? styles.today : ""}`}>
          <span className={styles.dayNumber}>{day}</span>
          <div className={styles.dayEvents}>
            {dayEvents.slice(0, 2).map((event, idx) => (
              <button
                key={event.id}
                className={`${styles.eventChip} ${styles[`eventChip${(idx % 3) + 1}`]}`}
                onClick={() => setSelectedEvent(event)}
                title={event.title}
              >
                {event.title.length > 10 ? event.title.substring(0, 10) + "..." : event.title}
              </button>
            ))}
            {dayEvents.length > 2 && (
              <span className={styles.moreEvents}>+{dayEvents.length - 2} more</span>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className={styles.calendarContainer}>
        <div className={styles.calendarHeader}>
          <button className={styles.calendarNavBtn} onClick={() => navigateMonth(-1)} aria-label="Previous month">
            <Icon name="chevronLeft" size={20} />
          </button>
          <h3 className={styles.calendarMonthTitle}>{formatMonthYear(currentMonth)}</h3>
          <button className={styles.calendarNavBtn} onClick={() => navigateMonth(1)} aria-label="Next month">
            <Icon name="chevronRight" size={20} />
          </button>
        </div>
        <div className={styles.calendarWeekDays}>
          {weekDays.map((day) => (
            <div key={day} className={styles.weekDay}>{day}</div>
          ))}
        </div>
        <div className={styles.calendarGrid}>{days}</div>
      </div>
    );
  };

  const renderEventCard = (event) => {
    const { month, day } = formatDate(event.date);
    const badge = getDateBadge(event.date);
    const participantCount = event.participants?.length || 0;

    return (
      <div
        key={event.id}
        className={styles.eventCard}
        onClick={() => setSelectedEvent(event)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === "Enter" && setSelectedEvent(event)}
      >
        <div className={styles.eventDate}>
          <span className={styles.eventMonth}>{month}</span>
          <span className={styles.eventDay}>{day}</span>
        </div>
        <div className={styles.eventInfo}>
          <div className={styles.eventTitleRow}>
            <h3 className={styles.eventTitle}>{event.title}</h3>
            {badge && (
              <span className={`${styles.dateBadge} ${styles[`dateBadge_${badge.type}`]}`}>
                {badge.label}
              </span>
            )}
            {event.isEnrolled && (
              <span className={styles.enrolledBadge}>Enrolled</span>
            )}
            {event.hasPost ? (
              <span className={`${styles.eventPostBadge} ${styles.eventPostPublished}`}>
                Post published
              </span>
            ) : isStaff ? (
              <button
                type="button"
                className={`${styles.eventPostBadge} ${styles.eventPostMissing} ${styles.eventPostAction}`}
                onClick={(e) => {
                  e.stopPropagation();
                  openEventPostPrompt(event);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label={`Create a post for ${event.title}`}
              >
                Not posted · Create post
              </button>
            ) : (
              <span className={`${styles.eventPostBadge} ${styles.eventPostMissing}`}>
                Not posted
              </span>
            )}
          </div>
          <div className={styles.eventMeta}>
            <span className={styles.eventTime}>
              <Icon name="clock" size={14} />
              {event.time}
            </span>
            <span className={styles.eventLocation}>
              <Icon name="pin" size={14} />
              {event.location}
            </span>
            {participantCount > 0 && (
              <span className={styles.eventParticipants}>
                <Icon name="members" size={14} />
                {participantCount} going
              </span>
            )}
          </div>
          <p className={styles.eventDescription}>{event.description}</p>
          {event.admin && (
            <div className={styles.eventAdminRow}>
              {event.admin.profile_image ? (
                <img src={event.admin.profile_image} alt="" className={styles.adminAvatar} />
              ) : (
                <div className={styles.adminAvatarPlaceholder}>
                  <Icon name="user" size={12} />
                </div>
              )}
              <span className={styles.adminName}>{event.admin.full_name || "Organizer"}</span>
            </div>
          )}
        </div>
        <div className={styles.eventActions} onClick={(e) => e.stopPropagation()}>
          {isEventAdmin(event) && (
            <div className={styles.adminActions}>
              <button
                className={styles.iconButton}
                onClick={() => openEditModal(event)}
                title="Edit event"
              >
                <Icon name="pencil" size={16} />
              </button>
              <button
                className={styles.iconButton}
                onClick={() => openDeleteConfirm(event.id)}
                title="Delete event"
              >
                <Icon name="trash" size={16} />
              </button>
            </div>
          )}
          {!isPastEvent(event.date) && (
            <div className={styles.rsvpBlock}>
              {event.isEnrolled ? (
                <button
                  className={styles.unenrollButton}
                  disabled={pendingEventId === event.id}
                  onClick={() => handleUnenroll(event.id)}
                >
                  Unenroll
                </button>
              ) : (
                <button
                  className={styles.participateButton}
                  disabled={pendingEventId === event.id}
                  onClick={() => handleParticipate(event.id)}
                >
                  Participate
                </button>
              )}
              <p className={styles.rsvpHelperText}>
                {event.isEnrolled ? RSVP_COPY.helperJoined : RSVP_COPY.helperJoin}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderEventForm = (formData, setFormData, onSubmit, error, submitLabel) => (
    <form className={styles.createEventForm} onSubmit={onSubmit}>
      <div className={styles.createFormGroup}>
        <label>Title *</label>
        <input
          type="text"
          placeholder="Event title"
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          className={styles.createFormInput}
        />
      </div>
      <div className={styles.createFormGroup}>
        <label>Date *</label>
        <input
          type="date"
          min={getTodayDateString()}
          value={formData.date}
          onChange={(e) => setFormData({ ...formData, date: e.target.value })}
          className={styles.createFormInput}
        />
      </div>
      <div className={styles.createFormGroup}>
        <label>Time *</label>
        <input
          type="text"
          placeholder="e.g. 9:00 AM - 12:00 PM"
          value={formData.time}
          onChange={(e) => setFormData({ ...formData, time: e.target.value })}
          className={styles.createFormInput}
        />
      </div>
      <div className={styles.createFormGroup}>
        <label>Location *</label>
        <input
          type="text"
          placeholder="Event location"
          value={formData.location}
          onChange={(e) => setFormData({ ...formData, location: e.target.value })}
          className={styles.createFormInput}
        />
      </div>
      <div className={styles.createFormGroup}>
        <label>Description</label>
        <textarea
          placeholder="Describe the event..."
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className={styles.createFormTextarea}
          rows={3}
        />
      </div>
      {error && <p className={styles.createFormError}>{error}</p>}
      <button type="submit" className={styles.participateButton}>
        {submitLabel}
      </button>
    </form>
  );

  return (
    <div className={styles.eventsPage}>
      {/* Page Header */}
      <header className={styles.pageHeader}>
        <div className={styles.headerContent}>
          <h1 className={styles.pageTitle}>Events</h1>
          <button
            className={styles.createEventButton}
            disabled={!isStaff}
            onClick={() => setShowCreateModal(true)}
            title={!isStaff ? "You don't have permission to create events" : undefined}
            aria-label={isStaff ? "Create event" : "Create event - staff only"}
          >
            + Create Event
          </button>
        </div>
        <div className={styles.headerControls}>
          <div className={styles.tabBar} role="tablist" aria-label="Event filter">
            <button
              role="tab"
              aria-selected={activeTab === "upcoming"}
              className={`${styles.tabButton} ${activeTab === "upcoming" ? styles.tabButtonActive : ""}`}
              onClick={() => setActiveTab("upcoming")}
            >
              Upcoming
            </button>
            <button
              role="tab"
              aria-selected={activeTab === "my"}
              className={`${styles.tabButton} ${activeTab === "my" ? styles.tabButtonActive : ""}`}
              onClick={() => setActiveTab("my")}
            >
              My Events
            </button>
            <button
              role="tab"
              aria-selected={activeTab === "past"}
              className={`${styles.tabButton} ${activeTab === "past" ? styles.tabButtonActive : ""}`}
              onClick={() => setActiveTab("past")}
            >
              Past Events
            </button>
          </div>
          <label className={styles.toggleLabel}>
            <span>Calendar View</span>
            <div className={styles.toggleWrapper}>
              <input
                type="checkbox"
                checked={showCalendarView}
                onChange={(e) => setShowCalendarView(e.target.checked)}
                className={styles.toggleInput}
              />
              <div className={styles.toggleTrack}>
                <div className={styles.toggleThumb} />
              </div>
            </div>
          </label>
        </div>
      </header>

      {isLoading ? (
        <div className={styles.loadingState}>
          <div className={styles.spinner} />
          <p>Loading events...</p>
        </div>
      ) : (
        <>
          {/* Events List */}
          <section className={styles.eventsSection}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>
                {activeTab === "upcoming" ? "Upcoming Events" : activeTab === "my" ? "My Events" : "Past Events"}
              </h2>
              <div className={styles.searchWrapper}>
                <Icon name="search" size={18} className={styles.searchIcon} />
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder="Search events..."
                  value={searchEvent}
                  onChange={(e) => setSearchEvent(e.target.value)}
                />
              </div>
            </div>
            <div className={styles.eventsGrid}>
              {displayedEvents.length > 0 ? (
                displayedEvents.map((event) => renderEventCard(event))
              ) : (
                <div className={styles.emptyState}>
                  <Icon name="calendar" size={48} />
                  <h3>No events found</h3>
                  <p>
                    {searchEvent
                      ? "Try adjusting your search terms."
                      : activeTab === "my"
                      ? "You haven't enrolled in any upcoming events yet."
                      : activeTab === "past"
                      ? "No past events to show."
                      : "Check back later for upcoming events."}
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Calendar View */}
          {showCalendarView && (
            <section className={styles.eventsSection}>
              {renderCalendar()}
            </section>
          )}

          {/* Create Event Modal */}
          {showCreateModal && (
            <div className={styles.eventModal} onClick={() => setShowCreateModal(false)}>
              <div className={styles.eventModalContent} onClick={(e) => e.stopPropagation()}>
                <button className={styles.modalCloseBtn} onClick={() => setShowCreateModal(false)} aria-label="Close">
                  <Icon name="close" size={20} />
                </button>
                <h3 className={styles.modalTitle}>Create Event</h3>
                {renderEventForm(newEvent, setNewEvent, handleCreateEvent, createError, "Create Event")}
              </div>
            </div>
          )}

          {showCreateSuccess && (
            <div className={styles.eventModal} onClick={() => setShowCreateSuccess(false)}>
              <div
                className={styles.eventModalContent}
                role="dialog"
                aria-modal="true"
                aria-labelledby="event-created-title"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 id="event-created-title" className={styles.modalTitle}>Event Created</h3>
                <p className={styles.deleteConfirmText}>Your event has been created successfully.</p>
                <button
                  type="button"
                  className={styles.participateButton}
                  onClick={() => setShowCreateSuccess(false)}
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Edit Event Modal */}
          {showEditModal && (
            <div className={styles.eventModal} onClick={() => setShowEditModal(false)}>
              <div className={styles.eventModalContent} onClick={(e) => e.stopPropagation()}>
                <button className={styles.modalCloseBtn} onClick={() => setShowEditModal(false)} aria-label="Close">
                  <Icon name="close" size={20} />
                </button>
                <h3 className={styles.modalTitle}>Edit Event</h3>
                {renderEventForm(editEvent, setEditEvent, handleUpdateEvent, editError, "Save Changes")}
              </div>
            </div>
          )}

          {/* Delete Confirmation Modal */}
          {showDeleteConfirm && (
            <div className={styles.eventModal} onClick={() => setShowDeleteConfirm(false)}>
              <div className={styles.eventModalContent} onClick={(e) => e.stopPropagation()}>
                <button className={styles.modalCloseBtn} onClick={() => setShowDeleteConfirm(false)} aria-label="Close">
                  <Icon name="close" size={20} />
                </button>
                <h3 className={styles.modalTitle}>Delete Event</h3>
                <p className={styles.deleteConfirmText}>
                  Are you sure you want to delete this event? This action cannot be undone.
                </p>
                <div className={styles.deleteConfirmActions}>
                  <button
                    className={styles.unenrollButton}
                    onClick={() => setShowDeleteConfirm(false)}
                  >
                    Cancel
                  </button>
                  <button
                    className={styles.deleteConfirmButton}
                    onClick={handleDeleteEvent}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Event Details Modal */}
          {selectedEvent && (
            <div className={styles.eventModal} onClick={() => setSelectedEvent(null)}>
              <div className={styles.eventModalContent} onClick={(e) => e.stopPropagation()}>
                <button className={styles.modalCloseBtn} onClick={() => setSelectedEvent(null)} aria-label="Close">
                  <Icon name="close" size={20} />
                </button>
                <h3 className={styles.modalTitle}>Event Details</h3>
                <div className={styles.modalEventInfo}>
                  <h4>{selectedEvent.title}</h4>
                  <div className={styles.modalMeta}>
                    <p><Icon name="calendar" size={16} /> {formatFullDate(selectedEvent.date)}</p>
                    <p><Icon name="clock" size={16} /> {selectedEvent.time}</p>
                    <p><Icon name="pin" size={16} /> {selectedEvent.location}</p>
                  </div>
                  {selectedEvent.description && (
                    <p className={styles.modalDescription}>{selectedEvent.description}</p>
                  )}
                </div>

                {/* Organizer Section */}
                {selectedEvent.admin && (
                  <div className={styles.organizerSection}>
                    <h5 className={styles.organizerLabel}>Organizer</h5>
                    <div
                      className={styles.organizerCard}
                      onClick={() => router.push(`/ProfilePage/${selectedEvent.admin.id}`)}
                      role="button"
                      tabIndex={0}
                    >
                      {selectedEvent.admin.profile_image ? (
                        <img src={selectedEvent.admin.profile_image} alt="" className={styles.organizerAvatar} />
                      ) : (
                        <div className={styles.organizerAvatarPlaceholder}>
                          <Icon name="user" size={18} />
                        </div>
                      )}
                      <div className={styles.organizerInfo}>
                        <span className={styles.organizerName}>{selectedEvent.admin.full_name || "Organizer"}</span>
                        {selectedEvent.admin.primary_organization && (
                          <span className={styles.organizerOrg}>{selectedEvent.admin.primary_organization}</span>
                        )}
                      </div>
                      <span className={styles.viewProfileLink}>View Profile</span>
                    </div>
                  </div>
                )}

                {/* Participants Section */}
                {selectedEvent.participants?.length > 0 && (
                  <div className={styles.participantsSection}>
                    <h5 className={styles.organizerLabel}>
                      Participants ({selectedEvent.participants.length})
                    </h5>
                    <div className={styles.participantsList}>
                      {selectedEvent.participants.slice(0, 8).map((p) => (
                        <div
                          key={p.id}
                          className={styles.participantChip}
                          onClick={() => router.push(`/ProfilePage/${p.id}`)}
                          role="button"
                          tabIndex={0}
                        >
                          {p.profile_image ? (
                            <img src={p.profile_image} alt="" className={styles.participantAvatar} />
                          ) : (
                            <div className={styles.participantAvatarPlaceholder}>
                              <Icon name="user" size={10} />
                            </div>
                          )}
                          <span>{p.full_name}</span>
                        </div>
                      ))}
                      {selectedEvent.participants.length > 8 && (
                        <span className={styles.moreParticipants}>
                          +{selectedEvent.participants.length - 8} more
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Modal Actions */}
                <div className={styles.modalActions}>
                  {isStaff && !selectedEvent.hasPost && (
                    <button
                      className={styles.editButton}
                      onClick={() => openEventPostPrompt(selectedEvent)}
                    >
                      Create post
                    </button>
                  )}
                  {isEventAdmin(selectedEvent) && selectedEvent.hasPost && (
                    <button
                      className={styles.editButton}
                      onClick={() => openEventPostPrompt(selectedEvent)}
                    >
                      Update post
                    </button>
                  )}
                  {isEventAdmin(selectedEvent) && (
                    <>
                      <button
                        className={styles.editButton}
                        onClick={() => openEditModal(selectedEvent)}
                      >
                        <Icon name="pencil" size={14} />
                        Edit
                      </button>
                      <button
                        className={styles.deleteButton}
                        onClick={() => openDeleteConfirm(selectedEvent.id)}
                      >
                        <Icon name="trash" size={14} />
                        Delete
                      </button>
                    </>
                  )}
                  {!isPastEvent(selectedEvent.date) && (
                    <div className={`${styles.rsvpBlock} ${styles.modalRsvp}`}>
                      {selectedEvent.isEnrolled ? (
                        <button
                          className={styles.unenrollButton}
                          disabled={pendingEventId === selectedEvent.id}
                          onClick={() => {
                            handleUnenroll(selectedEvent.id);
                            setSelectedEvent(null);
                          }}
                        >
                          Unenroll
                        </button>
                      ) : (
                        <button
                          className={styles.participateButton}
                          disabled={pendingEventId === selectedEvent.id}
                          onClick={() => {
                            handleParticipate(selectedEvent.id);
                            setSelectedEvent(null);
                          }}
                        >
                          Participate
                        </button>
                      )}
                      <p className={styles.rsvpHelperText}>
                        {selectedEvent.isEnrolled ? RSVP_COPY.helperJoined : RSVP_COPY.helperJoin}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {eventPostStep && eventPostEvent && (
            <div
              className={styles.eventModal}
              onClick={closeEventPost}
            >
              {eventPostStep === "prompt" ? (
                <section
                  className={styles.eventModalContent}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="event-post-prompt-title"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    className={styles.modalCloseBtn}
                    onClick={closeEventPost}
                    aria-label="Close"
                  >
                    <Icon name="close" size={20} />
                  </button>
                  <h3 className={styles.modalTitle} id="event-post-prompt-title">
                    {eventPostEvent.isEditing
                      ? eventPostEvent.hasPost
                        ? "Update the event and its post?"
                        : "Update the event and create a post?"
                      : eventPostEvent.hasPost
                      ? "Update the post for this event?"
                      : "Create a post for this event?"}
                  </h3>
                  <p className={styles.eventPostHelper}>
                    {eventPostEvent.isNew
                      ? `Review “${eventPostEvent.title}” and choose whether to publish a post. The event will only be created after you make this choice.`
                      : eventPostEvent.isEditing
                      ? `Review the updated details for “${eventPostEvent.title}” and choose whether to update or create its post. The event changes will be saved after you make this choice.`
                      : eventPostEvent.hasPost
                      ? `The event details changed. Review and edit the updated draft before updating the post for “${eventPostEvent.title}”.`
                      : `Share “${eventPostEvent.title}” with the community. You can review and edit the post before it is created, or do this later from the event details.`}
                  </p>
                  <div className={styles.eventPostActions}>
                    <button
                      className={styles.unenrollButton}
                      onClick={
                        eventPostEvent.isNew || eventPostEvent.isEditing
                          ? handleCreateEventWithoutPost
                          : closeEventPost
                      }
                      disabled={isSavingEventPost}
                    >
                      {eventPostEvent.isNew || eventPostEvent.isEditing
                        ? isSavingEventPost
                          ? eventPostEvent.isNew ? "Creating event..." : "Updating event..."
                          : eventPostEvent.isNew ? "Create event without post" : "Update event without post"
                        : "Not now"}
                    </button>
                    <button
                      className={styles.createEventButton}
                      onClick={() => setEventPostStep("compose")}
                      disabled={isSavingEventPost}
                    >
                      {eventPostEvent.hasPost
                        ? eventPostEvent.isEditing ? "Update event and post" : "Update post"
                        : eventPostEvent.isEditing ? "Update event and create post" : "Create post"}
                    </button>
                  </div>
                  {eventPostError && (
                    <p className={styles.createFormError} role="alert">
                      {eventPostError}
                    </p>
                  )}
                </section>
              ) : (
                <form
                  className={`${styles.eventModalContent} ${styles.eventPostComposer}`}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="event-post-composer-title"
                  onSubmit={handleSaveEventPost}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    className={styles.modalCloseBtn}
                    onClick={closeEventPost}
                    aria-label="Close"
                    type="button"
                    disabled={isSavingEventPost}
                  >
                    <Icon name="close" size={20} />
                  </button>
                  <h3 className={styles.modalTitle} id="event-post-composer-title">
                    {eventPostEvent.isEditing
                      ? eventPostEvent.hasPost ? "Update event and post" : "Update event and create post"
                      : eventPostEvent.hasPost ? "Update event post" : "Create event post"}
                  </h3>
                  <p className={styles.eventPostHelper}>
                    {eventPostEvent.isNew || eventPostEvent.isEditing
                      ? "This post preview is generated from the event details below and cannot be edited directly."
                      : eventPostEvent.hasPost
                      ? "The post content isn't loaded from the server, so this draft uses the latest event details. Edit it before updating the existing post."
                      : "Edit the suggested post before sharing it with the community."}
                  </p>
                  {(eventPostEvent.isNew || eventPostEvent.isEditing) && (
                    <>
                      <p className={styles.eventPostHelper}>
                        Event details below will be saved with the event. The post preview updates as you make changes.
                      </p>
                      <div className={styles.eventPostDetails}>
                        <div className={styles.createFormGroup}>
                          <label htmlFor="event-post-title">Event title *</label>
                          <input
                            id="event-post-title"
                            type="text"
                            className={styles.createFormInput}
                            value={eventPostEvent.title}
                            onChange={(e) => updateEventPostDetail("title", e.target.value)}
                            required
                            disabled={isSavingEventPost}
                          />
                        </div>
                        <div className={styles.createFormGroup}>
                          <label htmlFor="event-post-date">Date *</label>
                          <input
                            id="event-post-date"
                            type="date"
                            min={getTodayDateString()}
                            className={styles.createFormInput}
                            value={eventPostEvent.date}
                            onChange={(e) => updateEventPostDetail("date", e.target.value)}
                            required
                            disabled={isSavingEventPost}
                          />
                        </div>
                        <div className={styles.createFormGroup}>
                          <label htmlFor="event-post-time">Time *</label>
                          <input
                            id="event-post-time"
                            type="text"
                            className={styles.createFormInput}
                            placeholder="e.g. 9:00 AM - 12:00 PM"
                            value={eventPostEvent.time}
                            onChange={(e) => updateEventPostDetail("time", e.target.value)}
                            required
                            disabled={isSavingEventPost}
                          />
                        </div>
                        <div className={styles.createFormGroup}>
                          <label htmlFor="event-post-location">Location *</label>
                          <input
                            id="event-post-location"
                            type="text"
                            className={styles.createFormInput}
                            value={eventPostEvent.location}
                            onChange={(e) => updateEventPostDetail("location", e.target.value)}
                            required
                            disabled={isSavingEventPost}
                          />
                        </div>
                        <div className={styles.createFormGroup}>
                          <label htmlFor="event-post-description">Description</label>
                          <textarea
                            id="event-post-description"
                            className={styles.createFormTextarea}
                            value={eventPostEvent.description}
                            onChange={(e) => updateEventPostDetail("description", e.target.value)}
                            rows={3}
                            disabled={isSavingEventPost}
                          />
                        </div>
                      </div>
                    </>
                  )}
                  <label className={styles.eventPostLabel} htmlFor="event-post-content">
                    Post content
                  </label>
                  <textarea
                    id="event-post-content"
                    className={`${styles.createFormTextarea} ${styles.eventPostTextarea}`}
                    value={getCurrentEventPostContent()}
                    onChange={
                      eventPostEvent.isNew || eventPostEvent.isEditing
                        ? undefined
                        : (e) => setEventPostContent(e.target.value)
                    }
                    aria-describedby="event-post-character-count"
                    readOnly={eventPostEvent.isNew || eventPostEvent.isEditing}
                    autoFocus
                    disabled={isSavingEventPost}
                  />
                  <div className={styles.eventPostFooter}>
                    <span
                      id="event-post-character-count"
                      className={
                        getCurrentEventPostContent().length > 1000
                          ? styles.eventPostCountError
                          : styles.eventPostCount
                      }
                      aria-live="polite"
                    >
                      {getCurrentEventPostContent().length}/1000
                    </span>
                    <div className={styles.eventPostActions}>
                      <button
                        className={styles.unenrollButton}
                        onClick={closeEventPost}
                        type="button"
                        disabled={isSavingEventPost}
                      >
                        Cancel
                      </button>
                      <button
                        className={styles.createEventButton}
                        type="submit"
                        disabled={
                          isSavingEventPost ||
                          !getCurrentEventPostContent().trim() ||
                          getCurrentEventPostContent().trim().length > 1000
                        }
                      >
                        {isSavingEventPost
                          ? eventPostEvent.hasPost
                            ? "Updating..."
                            : (eventPostEvent.isNew && !eventPostEvent.eventCreated) ||
                              (eventPostEvent.isEditing && !eventPostEvent.eventUpdated)
                              ? "Creating event and post..."
                              : "Creating..."
                          : eventPostEvent.hasPost
                          ? eventPostEvent.isEditing ? "Update event and post" : "Update post"
                          : eventPostEvent.isNew
                            ? "Create event and post"
                            : eventPostEvent.isEditing
                              ? "Update event and create post"
                              : "Create post"}
                      </button>
                    </div>
                  </div>
                  {eventPostError && (
                    <p className={styles.createFormError} role="alert">
                      {eventPostError}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}
        </>
      )}
      <div className={styles.toastRegion} aria-live="polite">
        {toast && (
          <div
            key={toast.id}
            className={`${styles.toast} ${
              toast.type === "error" ? styles.toastError : styles.toastSuccess
            }`}
            role={toast.type === "error" ? "alert" : undefined}
          >
            <ToastIcon size={18} />
            <span>{toast.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}

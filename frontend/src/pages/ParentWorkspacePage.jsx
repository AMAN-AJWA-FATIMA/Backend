import { useCallback, useEffect, useState } from "react";
import {
  Users,
  UserRound,
  Link2,
  ShieldCheck,
  RefreshCw,
  BookOpen,
  ArrowLeft,
} from "lucide-react";
import { useAuth } from "../features/auth/useAuth";
import { api } from "../lib/api";

function items(data) {
  return Array.isArray(data) ? data : data?.items || [];
}

function itemTitle(item) {
  return item?.name || item?.title || item?.label || "Untitled";
}

function pageText(page) {
  for (const field of [
    "content",
    "text",
    "body",
    "content_text",
    "description",
  ]) {
    if (typeof page?.[field] === "string" && page[field].trim()) {
      return page[field];
    }
  }
  return "";
}

function formatDate(value) {
  if (!value) return "Not provided";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not provided";

  return date.toLocaleDateString();
}

function getStudentAge(dateOfBirth) {
  if (
    typeof dateOfBirth !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)
  ) {
    return null;
  }

  const birthDate = new Date(`${dateOfBirth}T00:00:00.000Z`);

  if (
    Number.isNaN(birthDate.getTime()) ||
    birthDate.toISOString().slice(0, 10) !== dateOfBirth
  ) {
    return null;
  }

  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  if (birthDate > today) return null;

  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();

  if (
    today.getUTCMonth() < birthDate.getUTCMonth() ||
    (today.getUTCMonth() === birthDate.getUTCMonth() &&
      today.getUTCDate() < birthDate.getUTCDate())
  ) {
    age -= 1;
  }

  return age;
}

export default function ParentWorkspacePage() {
  const { user } = useAuth();

  const [profile, setProfile] = useState(null);
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [children, setChildren] = useState([]);
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [linking, setLinking] = useState(false);
  const [consentingId, setConsentingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [activeTab, setActiveTab] = useState("profile");

  // Selected student's read-only curriculum
  const [selectedChild, setSelectedChild] = useState(null);
  const [grades, setGrades] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [books, setBooks] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [pages, setPages] = useState([]);
  const [grade, setGrade] = useState(null);
  const [subject, setSubject] = useState(null);
  const [book, setBook] = useState(null);
  const [chapter, setChapter] = useState(null);
  const [page, setPage] = useState(null);
  const [curriculumLoading, setCurriculumLoading] = useState(false);

  const studentQuery = selectedChild
    ? `?student_id=${encodeURIComponent(selectedChild.user_id)}`
    : "";

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [parentProfile, linkedChildren] = await Promise.all([
        api("/profiles/parent/me"),
        api("/family/children"),
      ]);

      const childList = items(linkedChildren);
      setProfile(parentProfile);
      setProfileName(parentProfile?.name || "");
      setProfilePhone(parentProfile?.phone || "");
      setChildren(childList);

      if (
        selectedChild &&
        !childList.some((child) => child.user_id === selectedChild.user_id)
      ) {
        resetCurriculum();
      }
    } catch (err) {
      setError(err.message || "Unable to load your family workspace.");
    } finally {
      setLoading(false);
    }
  }, [selectedChild]);

  useEffect(() => {
    loadWorkspace();
    // Load the family workspace on initial mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetCurriculum() {
    setSelectedChild(null);
    setGrades([]);
    setSubjects([]);
    setBooks([]);
    setChapters([]);
    setPages([]);
    setGrade(null);
    setSubject(null);
    setBook(null);
    setChapter(null);
    setPage(null);
  }

  function clearBelow(level) {
    if (level <= 0) {
      setGrade(null);
      setSubject(null);
      setBook(null);
      setChapter(null);
      setPage(null);
      setSubjects([]);
      setBooks([]);
      setChapters([]);
      setPages([]);
    } else if (level === 1) {
      setSubject(null);
      setBook(null);
      setChapter(null);
      setPage(null);
      setBooks([]);
      setChapters([]);
      setPages([]);
    } else if (level === 2) {
      setBook(null);
      setChapter(null);
      setPage(null);
      setChapters([]);
      setPages([]);
    } else if (level === 3) {
      setChapter(null);
      setPage(null);
      setPages([]);
    } else {
      setPage(null);
    }
  }

  async function selectChild(child) {
    resetCurriculum();
    setSelectedChild(child);
    setActiveTab("curriculum");
    setCurriculumLoading(true);
    setError("");

    try {
      const data = await api(
        `/curriculum/grades?student_id=${encodeURIComponent(child.user_id)}`,
      );
      setGrades(items(data));
    } catch (err) {
      setError(err.message || "Unable to load this student’s curriculum.");
    } finally {
      setCurriculumLoading(false);
    }
  }

  async function selectGrade(value) {
    setCurriculumLoading(true);
    setError("");

    try {
      const data = await api(
        `/curriculum/grades/${value.id}/subjects${studentQuery}`,
      );
      clearBelow(0);
      setGrade(value);
      setSubjects(items(data));
    } catch (err) {
      setError(err.message || "Unable to load subjects.");
    } finally {
      setCurriculumLoading(false);
    }
  }

  async function selectSubject(value) {
    setCurriculumLoading(true);
    setError("");

    try {
      const data = await api(
        `/curriculum/subjects/${value.id}/books${studentQuery}`,
      );
      clearBelow(1);
      setSubject(value);
      setBooks(items(data));
    } catch (err) {
      setError(err.message || "Unable to load books.");
    } finally {
      setCurriculumLoading(false);
    }
  }

  async function selectBook(value) {
    setCurriculumLoading(true);
    setError("");

    try {
      const data = await api(
        `/curriculum/books/${value.id}/chapters${studentQuery}`,
      );
      clearBelow(2);
      setBook(value);
      setChapters(items(data));
    } catch (err) {
      setError(err.message || "Unable to load chapters.");
    } finally {
      setCurriculumLoading(false);
    }
  }

  async function selectChapter(value) {
    setCurriculumLoading(true);
    setError("");

    try {
      const data = await api(
        `/curriculum/chapters/${value.id}/pages${studentQuery}`,
      );
      clearBelow(3);
      setChapter(value);
      setPages(items(data));
    } catch (err) {
      setError(err.message || "Unable to load pages.");
    } finally {
      setCurriculumLoading(false);
    }
  }

  function backCurriculum() {
    if (page) setPage(null);
    else if (chapter) {
      setChapter(null);
      setPages([]);
    } else if (book) {
      setBook(null);
      setChapters([]);
    } else if (subject) {
      setSubject(null);
      setBooks([]);
    } else if (grade) {
      setGrade(null);
      setSubjects([]);
    } else {
      resetCurriculum();
      setActiveTab("link");
    }
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    const name = profileName.trim();
    const phone = profilePhone.trim();

    if (!name) {
      setError("Enter your name before saving your profile.");
      return;
    }

    setSavingProfile(true);

    try {
      const updated = await api("/profiles/parent/me", {
        method: "PATCH",
        body: JSON.stringify({
          name,
          phone: phone || null,
        }),
      });

      setProfile(updated);
      setProfileName(updated?.name || name);
      setProfilePhone(updated?.phone || "");
      setMessage("Parent profile updated successfully.");
    } catch (err) {
      setError(err.message || "Unable to save your parent profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleLinkChild(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    const code = inviteCode.trim().toUpperCase();

    if (!/^[A-Z0-9]{6}$/.test(code)) {
      setError("Enter the six-character invite code provided by the student.");
      return;
    }

    setLinking(true);

    try {
      await api("/family/link", {
        method: "POST",
        body: JSON.stringify({ code }),
      });

      setInviteCode("");
      setMessage("Student linked successfully.");

      const linkedChildren = await api("/family/children");
      setChildren(items(linkedChildren));
    } catch (err) {
      setError(err.message || "Unable to link this student.");
    } finally {
      setLinking(false);
    }
  }

  async function handleConsent(studentId) {
    setError("");
    setMessage("");
    setConsentingId(studentId);

    try {
      await api(`/family/children/${studentId}/consent`, {
        method: "POST",
        body: JSON.stringify({ consent_given: true }),
      });

      setMessage("Parental consent recorded successfully.");
      const linkedChildren = await api("/family/children");
      setChildren(items(linkedChildren));
    } catch (err) {
      setError(err.message || "Unable to record parental consent.");
    } finally {
      setConsentingId(null);
    }
  }

  const pageNumber = page?.page_no ?? page?.page_number ?? page?.number;

  return (
    <div className="content-section parent-workspace">
      <div className="section-heading">
        <div>
          <span className="eyebrow">FAMILY WORKSPACE</span>
          <h2>Parent dashboard</h2>
          <p className="muted">
            Manage linked students, explore their curriculum, and record
            consent.
          </p>
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={loadWorkspace}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="success-message" role="status">
          {message}
        </p>
      )}

      <div
        className="parent-tabs"
        role="tablist"
        aria-label="Parent workspace sections"
      >
        <button
          type="button"
          id="parent-tab-profile"
          role="tab"
          aria-selected={activeTab === "profile"}
          aria-controls="parent-panel-profile"
          tabIndex={activeTab === "profile" ? 0 : -1}
          className={`parent-tab${activeTab === "profile" ? " active" : ""}`}
          onClick={() => setActiveTab("profile")}
        >
          <UserRound size={16} />
          Profile
        </button>
        <button
          type="button"
          id="parent-tab-link"
          role="tab"
          aria-selected={activeTab === "link"}
          aria-controls="parent-panel-link"
          tabIndex={activeTab === "link" ? 0 : -1}
          className={`parent-tab${activeTab === "link" ? " active" : ""}`}
          onClick={() => setActiveTab("link")}
        >
          <Link2 size={16} />
          Link Student
        </button>
        <button
          type="button"
          id="parent-tab-curriculum"
          role="tab"
          aria-selected={activeTab === "curriculum"}
          aria-controls="parent-panel-curriculum"
          tabIndex={activeTab === "curriculum" ? 0 : -1}
          className={`parent-tab${activeTab === "curriculum" ? " active" : ""}`}
          onClick={() => setActiveTab("curriculum")}
        >
          <BookOpen size={16} />
          Curriculum
        </button>
      </div>

      <div
        id="parent-panel-profile"
        role="tabpanel"
        aria-labelledby="parent-tab-profile"
        hidden={activeTab !== "profile"}
        className="parent-tab-panel"
      >
        <section className="parent-summary">
          <div className="parent-summary-icon">
            <UserRound size={24} />
          </div>
          <div>
            <span className="eyebrow">PARENT ACCOUNT</span>
            <h3>{profile?.name || user?.full_name || "Parent"}</h3>
            <p className="muted">{user?.email}</p>
            <p className="muted">Phone: {profile?.phone || "Not provided"}</p>
          </div>
        </section>

        <section className="parent-panel parent-profile-editor">
          <div className="parent-panel-heading">
            <div>
              <span className="eyebrow">PERSONAL INFORMATION</span>
              <h3>Parent profile</h3>
            </div>
            <UserRound size={21} />
          </div>

          <p className="muted">
            Update the personal details associated with your parent account.
            Your email address is managed by your sign-in account.
          </p>

          <form className="parent-profile-form" onSubmit={handleSaveProfile}>
            <label htmlFor="parent-profile-name">Full name</label>
            <input
              id="parent-profile-name"
              value={profileName}
              onChange={(event) => setProfileName(event.target.value)}
              maxLength={150}
              autoComplete="name"
              required
            />

            <label htmlFor="parent-profile-email">Account email</label>
            <input
              id="parent-profile-email"
              type="email"
              value={user?.email || ""}
              readOnly
              disabled
            />

            <label htmlFor="parent-profile-phone">
              Phone number (optional)
            </label>
            <input
              id="parent-profile-phone"
              type="tel"
              value={profilePhone}
              onChange={(event) => setProfilePhone(event.target.value)}
              maxLength={30}
              autoComplete="tel"
            />

            <button
              type="submit"
              className="primary-button"
              disabled={savingProfile || loading}
            >
              {savingProfile ? "Saving profile…" : "Save profile"}
            </button>
          </form>
        </section>
      </div>

      <div
        id="parent-panel-link"
        role="tabpanel"
        aria-labelledby="parent-tab-link"
        hidden={activeTab !== "link"}
        className="parent-tab-panel"
      >
        <section className="parent-panel">
          <div className="parent-panel-heading">
            <div>
              <span className="eyebrow">ACCOUNT CONNECTION</span>
              <h3>Link a student</h3>
            </div>
            <Link2 size={21} />
          </div>

          <p className="muted">
            Ask the student to generate an invite code from their dashboard.
            Enter that code below to link the accounts.
          </p>

          <form className="parent-link-form" onSubmit={handleLinkChild}>
            <input
              aria-label="Student invite code"
              placeholder="Enter six-character code"
              value={inviteCode}
              onChange={(event) =>
                setInviteCode(event.target.value.toUpperCase().slice(0, 6))
              }
              maxLength={6}
              autoComplete="off"
              required
            />
            <button className="primary-button" type="submit" disabled={linking}>
              {linking ? "Linking…" : "Link student"}
            </button>
          </form>
        </section>

        <section className="parent-panel">
          <div className="parent-panel-heading">
            <div>
              <span className="eyebrow">CONNECTED ACCOUNTS</span>
              <h3>Linked students</h3>
            </div>
            <Users size={21} />
          </div>

          {loading ? (
            <p className="muted">Loading family information…</p>
          ) : children.length === 0 ? (
            <div className="parent-empty-state">
              <Users size={28} />
              <h4>No linked students yet</h4>
              <p className="muted">
                A student's account will appear here after you link it using
                their invite code.
              </p>
            </div>
          ) : (
            <div className="parent-children-list">
              {children.map((child) => (
                <article className="parent-child-card" key={child.user_id}>
                  <div className="parent-child-avatar">
                    <UserRound size={21} />
                  </div>

                  <div className="parent-child-details">
                    <h4>{child.name}</h4>

                    <p className="muted">
                      School: {child.school || "Not provided"}
                    </p>

                    <p className="muted">Grade ID: {child.grade_id}</p>

                    <p className="muted">
                      Exam date: {formatDate(child.exam_date)}
                    </p>

                    <p className="parent-child-language">
                      Tutor language: {child.preferred_language || "English"}
                    </p>
                  </div>

                  <div className="parent-child-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => selectChild(child)}
                    >
                      <BookOpen size={15} />
                      View curriculum
                    </button>

                    {getStudentAge(child.date_of_birth) === null ? (
                      <span className="consent-status">
                        Date of birth required or invalid for consent check
                      </span>
                    ) : getStudentAge(child.date_of_birth) >= 18 ? (
                      <span className="consent-status">
                        Parental consent not required (18+)
                      </span>
                    ) : child.parent_consent_given ? (
                      <span className="consent-status">
                        <ShieldCheck size={15} />
                        Consent recorded:{" "}
                        {formatDate(child.parent_consent_date)}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => handleConsent(child.user_id)}
                        disabled={consentingId === child.user_id}
                      >
                        {consentingId === child.user_id
                          ? "Recording…"
                          : "Give consent"}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      <div
        id="parent-panel-curriculum"
        role="tabpanel"
        aria-labelledby="parent-tab-curriculum"
        hidden={activeTab !== "curriculum"}
        className="parent-tab-panel"
      >
        {selectedChild ? (
          <section className="parent-panel parent-curriculum-panel">
            <div className="parent-panel-heading">
              <div>
                <span className="eyebrow">READ-ONLY STUDENT VIEW</span>
                <h3>{selectedChild.name}'s curriculum</h3>
                <p className="muted">
                  Explore the learning material assigned to this student.
                </p>
              </div>
              <BookOpen size={22} />
            </div>

            <button
              type="button"
              className="secondary-button parent-curriculum-back"
              onClick={backCurriculum}
            >
              <ArrowLeft size={16} />
              {page || chapter || book || subject || grade
                ? "Back"
                : "All students"}
            </button>

            <div className="curriculum-breadcrumb">
              {[grade, subject, book, chapter]
                .filter(Boolean)
                .map(itemTitle)
                .join(" / ")}
            </div>

            {curriculumLoading && <p className="muted">Loading curriculum…</p>}

            {!curriculumLoading && !grade && (
              <div className="data-grid">
                {grades.map((item) => (
                  <button
                    type="button"
                    className="data-card curriculum-item"
                    key={item.id}
                    onClick={() => selectGrade(item)}
                  >
                    <BookOpen size={23} />
                    <h3>{itemTitle(item)}</h3>
                    <span className="card-link">Explore subjects →</span>
                  </button>
                ))}
              </div>
            )}

            {!curriculumLoading && grade && !subject && (
              <div className="data-grid">
                {subjects.map((item) => (
                  <button
                    type="button"
                    className="data-card curriculum-item"
                    key={item.id}
                    onClick={() => selectSubject(item)}
                  >
                    <BookOpen size={23} />
                    <h3>{itemTitle(item)}</h3>
                    <span className="card-link">Explore books →</span>
                  </button>
                ))}
              </div>
            )}

            {!curriculumLoading && subject && !book && (
              <div className="data-grid">
                {books.map((item) => (
                  <button
                    type="button"
                    className="data-card curriculum-item"
                    key={item.id}
                    onClick={() => selectBook(item)}
                  >
                    <BookOpen size={23} />
                    <h3>{itemTitle(item)}</h3>
                    <span className="card-link">Open book →</span>
                  </button>
                ))}
              </div>
            )}

            {!curriculumLoading && book && !chapter && (
              <div className="data-grid">
                {chapters.map((item) => (
                  <button
                    type="button"
                    className="data-card curriculum-item"
                    key={item.id}
                    onClick={() => selectChapter(item)}
                  >
                    <BookOpen size={23} />
                    <h3>{itemTitle(item)}</h3>
                    <span className="card-link">Read chapter →</span>
                  </button>
                ))}
              </div>
            )}

            {!curriculumLoading && chapter && !page && (
              <div className="data-grid">
                {pages.map((item, index) => (
                  <button
                    type="button"
                    className="data-card curriculum-item"
                    key={item.id}
                    onClick={() => setPage(item)}
                  >
                    <BookOpen size={23} />
                    <h3>
                      Page{" "}
                      {item.page_no ??
                        item.page_number ??
                        item.number ??
                        index + 1}
                    </h3>
                    <span className="card-link">Open page →</span>
                  </button>
                ))}
              </div>
            )}

            {!curriculumLoading && page && (
              <article className="reader-panel">
                <div className="reader-toolbar">
                  <div>
                    <span className="eyebrow">{itemTitle(chapter)}</span>
                    <h3>Page {pageNumber ?? ""}</h3>
                  </div>
                  <span className="consent-status">Read-only view</span>
                </div>
                <div className="reader-content">
                  {pageText(page) ||
                    "No readable text is available for this page."}
                </div>
              </article>
            )}

            {!curriculumLoading && !grade && grades.length === 0 && (
              <p className="empty-state">
                No curriculum grade is assigned to this student.
              </p>
            )}
            {!curriculumLoading &&
              grade &&
              !subject &&
              subjects.length === 0 && (
                <p className="empty-state">
                  No subjects are currently available.
                </p>
              )}
            {!curriculumLoading && subject && !book && books.length === 0 && (
              <p className="empty-state">
                No published books are currently available.
              </p>
            )}
            {!curriculumLoading &&
              book &&
              !chapter &&
              chapters.length === 0 && (
                <p className="empty-state">
                  No chapters are currently available.
                </p>
              )}
            {!curriculumLoading && chapter && !page && pages.length === 0 && (
              <p className="empty-state">No pages are currently available.</p>
            )}
          </section>
        ) : (
          <section className="parent-panel parent-curriculum-panel">
            <div className="parent-panel-heading">
              <div>
                <span className="eyebrow">READ-ONLY STUDENT VIEW</span>
                <h3>Choose a student</h3>
                <p className="muted">
                  Select a linked student to explore their assigned curriculum.
                </p>
              </div>
              <BookOpen size={22} />
            </div>

            {loading ? (
              <p className="muted">Loading linked students…</p>
            ) : children.length === 0 ? (
              <div className="parent-empty-state">
                <Users size={28} />
                <h4>No linked students yet</h4>
                <p className="muted">
                  Link a student first to view their curriculum.
                </p>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setActiveTab("link")}
                >
                  Go to Link Student
                </button>
              </div>
            ) : (
              <div className="parent-curriculum-student-list">
                {children.map((child) => (
                  <button
                    type="button"
                    className="parent-curriculum-student"
                    key={child.user_id}
                    onClick={() => selectChild(child)}
                  >
                    <UserRound size={18} />
                    <span>{child.name}</span>
                    <BookOpen size={16} />
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

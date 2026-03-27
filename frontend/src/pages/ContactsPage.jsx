import {
  startTransition,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { api, buildQuery, formatDateTime, initials } from "../api";
import { Modal } from "../components/Modal";
import { useToast } from "../components/ToastProvider";
import {
  Avatar,
  Button,
  EmptyState,
  IconButton,
  Loader,
  PageHeader,
  Panel,
  Progress,
  Tag,
} from "../components/ui";

const EMPTY_FORM = {
  name: "",
  email: "",
  company: "",
  tags: "",
};

export function ContactsPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const { pushToast } = useToast();
  const [contacts, setContacts] = useState([]);
  const [tagSummary, setTagSummary] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState({ contact: null, emails: [] });
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [activeTag, setActiveTag] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState("");

  const deferredSearch = useDeferredValue(search);

  const loadContacts = async () => {
    try {
      const [contactData, tagData] = await Promise.all([
        api("/api/contacts/?limit=250"),
        api("/api/contacts/meta/tags?limit=12"),
      ]);
      setContacts(contactData);
      setTagSummary(tagData);
      setSelectedId((current) => {
        if (current && contactData.some((contact) => contact.id === current)) {
          return current;
        }
        return contactData[0]?.id || null;
      });
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (contactId) => {
    if (!contactId) {
      setDetail({ contact: null, emails: [] });
      return;
    }
    setDetailLoading(true);
    try {
      const [contact, emails] = await Promise.all([
        api(`/api/contacts/${contactId}`),
        api(`/api/emails/${buildQuery({ contact_id: contactId, limit: 8 })}`),
      ]);
      setDetail({ contact, emails });
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    loadContacts();
  }, []);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    }
  }, [selectedId]);

  const filteredContacts = contacts.filter((contact) => {
    const query = deferredSearch.trim().toLowerCase();
    const matchesQuery =
      !query ||
      contact.name.toLowerCase().includes(query) ||
      contact.email.toLowerCase().includes(query) ||
      (contact.company || "").toLowerCase().includes(query);
    const matchesTag =
      !activeTag || (contact.tags || []).some((tag) => tag === activeTag);
    return matchesQuery && matchesTag;
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      await api("/api/contacts/", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          company: form.company.trim(),
          tags: form.tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
        }),
      });
      pushToast("Contact added", "success");
      setModalOpen(false);
      setForm(EMPTY_FORM);
      await loadContacts();
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const refreshAi = async (contactId) => {
    setBusyId(contactId);
    try {
      await api(`/api/contacts/${contactId}/profile-ai`, { method: "POST" });
      pushToast("AI profile refreshed", "success");
      await loadContacts();
      await loadDetail(contactId);
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setBusyId("");
    }
  };

  const deleteContact = async (contact) => {
    if (!window.confirm(`Delete ${contact.name}? This cannot be undone.`)) {
      return;
    }
    setBusyId(contact.id);
    try {
      await api(`/api/contacts/${contact.id}`, { method: "DELETE" });
      pushToast(`${contact.name} deleted`, "success");
      if (selectedId === contact.id) {
        setSelectedId(null);
      }
      await loadContacts();
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setBusyId("");
    }
  };

  const importCsv = async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/contacts/import/csv", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Import failed");
      }
      pushToast(`Imported ${data.imported} contacts`, "success");
      await loadContacts();
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      event.target.value = "";
    }
  };

  const selectedContact = detail.contact || contacts.find((contact) => contact.id === selectedId);

  if (loading) {
    return <Loader label="Loading contact intelligence" />;
  }

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Relationship Graph"
        title="Operate on people, not rows."
        description="Search, segment, enrich, and prioritize contacts with AI-generated context and live email history."
        actions={
          <>
            <Button
              icon="upload"
              onClick={() => fileInputRef.current?.click()}
              variant="secondary"
            >
              Import CSV
            </Button>
            <Button icon="plus" onClick={() => setModalOpen(true)}>
              Add contact
            </Button>
          </>
        }
        stats={[
          {
            label: "Total contacts",
            value: contacts.length,
            helper: "Scored and searchable",
          },
          {
            label: "Segments",
            value: tagSummary.length,
            helper: "Audience slices available",
          },
          {
            label: "Current filter",
            value: activeTag || "All contacts",
            helper: deferredSearch ? `Searching "${deferredSearch}"` : "No active search",
          },
        ]}
      />

      <input
        accept=".csv"
        hidden
        onChange={importCsv}
        ref={fileInputRef}
        type="file"
      />

      <section className="workspace-grid contacts-grid">
        <Panel
          className="contacts-panel"
          subtitle={`${filteredContacts.length} results`}
          title="Contact graph"
        >
          <div className="toolbar">
            <label className="search-wrap">
              <input
                className="input"
                onChange={(event) =>
                  startTransition(() => setSearch(event.target.value))
                }
                placeholder="Search name, email, or company"
                value={search}
              />
            </label>
          </div>

          <div className="chip-row">
            <Tag active={!activeTag} onClick={() => setActiveTag("")}>
              All
            </Tag>
            {tagSummary.map((item) => (
              <Tag
                active={activeTag === item.tag}
                key={item.tag}
                onClick={() =>
                  setActiveTag((current) => (current === item.tag ? "" : item.tag))
                }
                tone="accent"
              >
                {item.tag} · {item.count}
              </Tag>
            ))}
          </div>

          {filteredContacts.length ? (
            <div className="stack-list">
              {filteredContacts.map((contact) => {
                const score = Math.round(contact.ai_profile?.engagement_score || 0);
                const probability = Math.round(
                  (contact.ai_profile?.response_probability || 0) * 100,
                );
                const active = selectedId === contact.id;

                return (
                  <article
                    className={`contact-card ${active ? "contact-card-active" : ""}`.trim()}
                    key={contact.id}
                    onClick={() => setSelectedId(contact.id)}
                  >
                    <div className="contact-card-main">
                      <Avatar name={contact.name} />
                      <div className="contact-card-copy">
                        <div className="title-line">
                          <strong>{contact.name}</strong>
                          <span>{contact.company || "Independent"}</span>
                        </div>
                        <p className="mono">{contact.email}</p>
                        <div className="chip-row chip-row-tight">
                          {(contact.tags || []).length ? (
                            contact.tags.map((tag) => (
                              <span className="static-chip" key={tag}>
                                {tag}
                              </span>
                            ))
                          ) : (
                            <span className="muted">No tags yet</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="contact-card-side">
                      <div className="score-stack">
                        <span>{score}% engagement</span>
                        <Progress value={score} />
                        <small>{probability}% reply probability</small>
                      </div>
                      <div className="card-actions">
                        <Button
                          className="small-button"
                          href={`/compose?contact=${contact.id}`}
                          icon="compose"
                          variant="ghost"
                        >
                          Compose
                        </Button>
                        <IconButton
                          className={busyId === contact.id ? "button-busy" : ""}
                          icon="spark"
                          label="Refresh AI profile"
                          onClick={(event) => {
                            event.stopPropagation();
                            refreshAi(contact.id);
                          }}
                        />
                        <IconButton
                          icon="trash"
                          label="Delete contact"
                          onClick={(event) => {
                            event.stopPropagation();
                            deleteContact(contact);
                          }}
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              action={<Button icon="plus" onClick={() => setModalOpen(true)}>Add contact</Button>}
              description="No contacts match the current filters. Clear the tag/search inputs or import a new list."
              icon="contacts"
              title="No contacts found"
            />
          )}
        </Panel>

        <Panel
          className="detail-panel"
          subtitle={selectedContact?.email || "Choose a contact to inspect"}
          title="Profile intelligence"
        >
          {detailLoading ? (
            <Loader label="Loading profile detail" />
          ) : selectedContact ? (
            <div className="detail-stack">
              <div className="profile-hero">
                <div className="profile-copy">
                  <Avatar name={selectedContact.name} size="large" />
                  <div>
                    <h2>{selectedContact.name}</h2>
                    <p>{selectedContact.company || "Independent operator"}</p>
                    <span className="mono">{selectedContact.email}</span>
                  </div>
                </div>
                <div className="hero-actions">
                  <Button
                    href={`/compose?contact=${selectedContact.id}`}
                    icon="send"
                  >
                    Compose
                  </Button>
                  <Button
                    icon="spark"
                    onClick={() => refreshAi(selectedContact.id)}
                    variant="secondary"
                  >
                    Refresh AI
                  </Button>
                </div>
              </div>

              <div className="stats-inline-grid">
                <div className="mini-stat">
                  <span>Engagement</span>
                  <strong>
                    {Math.round(selectedContact.ai_profile?.engagement_score || 0)}%
                  </strong>
                </div>
                <div className="mini-stat">
                  <span>Reply chance</span>
                  <strong>
                    {Math.round(
                      (selectedContact.ai_profile?.response_probability || 0) * 100,
                    )}
                    %
                  </strong>
                </div>
                <div className="mini-stat">
                  <span>Follow-ups</span>
                  <strong>{selectedContact.metadata?.follow_up_count || 0}</strong>
                </div>
              </div>

              <div className="info-grid">
                <div className="insight-card">
                  <p className="eyebrow">AI Summary</p>
                  <p>
                    {selectedContact.ai_profile?.summary ||
                      "No AI summary yet. Trigger a profile refresh after a few email interactions."}
                  </p>
                </div>
                <div className="insight-card">
                  <p className="eyebrow">Interest tags</p>
                  <div className="chip-row">
                    {(selectedContact.ai_profile?.interest_tags || []).length ? (
                      selectedContact.ai_profile.interest_tags.map((tag) => (
                        <span className="static-chip accent-chip" key={tag}>
                          {tag}
                        </span>
                      ))
                    ) : (
                      <p className="muted">No inferred interests yet</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="insight-card">
                <p className="eyebrow">Audience tags</p>
                <div className="chip-row">
                  {(selectedContact.tags || []).length ? (
                    selectedContact.tags.map((tag) => (
                      <span className="static-chip" key={tag}>
                        {tag}
                      </span>
                    ))
                  ) : (
                    <p className="muted">No segmentation tags assigned</p>
                  )}
                </div>
              </div>

              <div className="timeline-list">
                <div className="timeline-head">
                  <h3>Recent emails</h3>
                  <span>{detail.emails.length} items</span>
                </div>
                {detail.emails.length ? (
                  detail.emails.map((email) => (
                    <article className="timeline-card" key={email.id}>
                      <div className="timeline-card-head">
                        <span className="timeline-type">{email.direction}</span>
                        <span>{formatDateTime(email.timestamp)}</span>
                      </div>
                      <strong>{email.subject}</strong>
                      <p>{email.ai_analysis?.summary || email.body.slice(0, 160)}</p>
                    </article>
                  ))
                ) : (
                  <EmptyState
                    action={
                      <Button
                        icon="compose"
                        onClick={() => navigate(`/compose?contact=${selectedContact.id}`)}
                      >
                        Write first email
                      </Button>
                    }
                    description="This contact does not have a message history yet."
                    icon="mail"
                    title="No email history"
                  />
                )}
              </div>
            </div>
          ) : (
            <EmptyState
              description="Select a contact from the graph to inspect AI profile data and recent message history."
              icon="brain"
              title="No contact selected"
            />
          )}
        </Panel>
      </section>

      <Modal
        description="Add an individual contact with optional company and audience tags."
        onClose={() => setModalOpen(false)}
        open={modalOpen}
        title="Add a new contact"
      >
        <form className="form-stack" onSubmit={handleSubmit}>
          <label className="field">
            <span>Name</span>
            <input
              className="input"
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="Jane Founder"
              required
              value={form.name}
            />
          </label>
          <label className="field">
            <span>Email</span>
            <input
              className="input"
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder="jane@company.com"
              required
              type="email"
              value={form.email}
            />
          </label>
          <label className="field">
            <span>Company</span>
            <input
              className="input"
              onChange={(event) => setForm((current) => ({ ...current, company: event.target.value }))}
              placeholder="Northstar Labs"
              value={form.company}
            />
          </label>
          <label className="field">
            <span>Tags</span>
            <input
              className="input"
              onChange={(event) => setForm((current) => ({ ...current, tags: event.target.value }))}
              placeholder="founder, warm, enterprise"
              value={form.tags}
            />
          </label>
          <div className="modal-actions">
            <Button onClick={() => setModalOpen(false)} type="button" variant="ghost">
              Cancel
            </Button>
            <Button icon="plus" type="submit">
              {submitting ? "Adding..." : "Add contact"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

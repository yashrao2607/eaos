import {
  startTransition,
  useDeferredValue,
  useEffect,
  useState,
} from "react";
import { useSearchParams } from "react-router-dom";
import { api, buildQuery, formatDateTime } from "../api";
import { useToast } from "../components/ToastProvider";
import {
  Avatar,
  Button,
  EmptyState,
  Loader,
  PageHeader,
  Panel,
  Tag,
} from "../components/ui";

const QUICK_MODES = [
  {
    label: "Warm intro",
    subject: "Quick intro",
    instructions: "Write a friendly first-touch introduction email.",
  },
  {
    label: "Follow-up",
    subject: "Following up",
    instructions: "Write a follow-up that references previous context and asks for a lightweight next step.",
  },
  {
    label: "Meeting recap",
    subject: "Recap and next steps",
    instructions: "Draft a concise recap email with action items and a clear CTA.",
  },
];

export function ComposePage() {
  const [searchParams] = useSearchParams();
  const { pushToast } = useToast();
  const [contacts, setContacts] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedContact, setSelectedContact] = useState(null);
  const [selectedHistoryEmail, setSelectedHistoryEmail] = useState(null);
  const [replySuggestion, setReplySuggestion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [context, setContext] = useState("");
  const [instructions, setInstructions] = useState("");
  const [generating, setGenerating] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [sending, setSending] = useState(false);

  const deferredSearch = useDeferredValue(contactSearch);
  const preselectedId = searchParams.get("contact");

  const loadContacts = async () => {
    try {
      const data = await api("/api/contacts/?limit=500");
      setContacts(data);
      if (preselectedId) {
        const found = data.find((contact) => contact.id === preselectedId);
        if (found) {
          setSelectedContact(found);
        }
      }
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const loadHistory = async (contactId) => {
    if (!contactId) {
      setHistory([]);
      setSelectedHistoryEmail(null);
      setReplySuggestion(null);
      return;
    }
    setHistoryLoading(true);
    try {
      const data = await api(`/api/emails/${buildQuery({ contact_id: contactId, limit: 12 })}`);
      setHistory(data);
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadContacts();
  }, []);

  useEffect(() => {
    if (selectedContact?.id) {
      setSelectedHistoryEmail(null);
      setReplySuggestion(null);
      loadHistory(selectedContact.id);
    }
  }, [selectedContact?.id]);

  const visibleContacts = contacts
    .filter((contact) => {
      const query = deferredSearch.trim().toLowerCase();
      if (!query) {
        return true;
      }
      return (
        contact.name.toLowerCase().includes(query) ||
        contact.email.toLowerCase().includes(query) ||
        (contact.company || "").toLowerCase().includes(query)
      );
    })
    .slice(0, deferredSearch ? 8 : 6);

  const selectHistoryEmail = (email) => {
    setSelectedHistoryEmail(email);
    setReplySuggestion(null);
    setContext(email.body);
    if (!subject.trim()) {
      setSubject(
        email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`,
      );
    }
  };

  const generateDraft = async () => {
    if (!selectedContact) {
      pushToast("Select a contact first", "error");
      return;
    }
    if (!subject.trim()) {
      pushToast("Add a subject to guide the AI draft", "error");
      return;
    }

    setGenerating(true);
    try {
      const data = await api("/api/emails/generate-draft", {
        method: "POST",
        body: JSON.stringify({
          contact_id: selectedContact.id,
          subject: subject.trim(),
          context: context.trim(),
          instructions: instructions.trim(),
        }),
      });
      setReplySuggestion(null);
      setBody(data.body);
      pushToast("Draft generated", "success");
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setGenerating(false);
    }
  };

  const suggestReply = async () => {
    if (!selectedContact) {
      pushToast("Select a contact first", "error");
      return;
    }
    if (!selectedHistoryEmail) {
      pushToast("Pick a previous email first", "error");
      return;
    }

    setSuggesting(true);
    try {
      const data = await api(`/api/emails/${selectedHistoryEmail.id}/reply`, {
        method: "POST",
        body: JSON.stringify({
          notes: instructions.trim(),
        }),
      });
      setReplySuggestion(data);
      setSubject(data.suggested_subject);
      setBody(data.suggested_reply);
      setContext(data.thread_summary || selectedHistoryEmail.body);
      pushToast("Reply suggestion ready", "success");
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setSuggesting(false);
    }
  };

  const sendEmail = async () => {
    if (!selectedContact) {
      pushToast("Select a contact first", "error");
      return;
    }
    if (!subject.trim() || !body.trim()) {
      pushToast("Subject and message body are required", "error");
      return;
    }

    setSending(true);
    try {
      await api("/api/emails/send", {
        method: "POST",
        body: JSON.stringify({
          contact_id: selectedContact.id,
          subject: subject.trim(),
          body: body.trim(),
        }),
      });
      pushToast(`Email sent to ${selectedContact.email}`, "success");
      setBody("");
      setContext("");
      setInstructions("");
      setReplySuggestion(null);
      await loadHistory(selectedContact.id);
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <Loader label="Loading compose workspace" />;
  }

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Reply Copilot"
        title="Read the thread, understand the context, ship the right reply."
        description="Select a contact, inspect the message history, let AI extract the thread context, then approve and send a reply from one clean workspace."
        actions={
          <>
            <Button icon="spark" onClick={generateDraft} variant="ghost">
              {generating ? "Generating..." : "Generate new draft"}
            </Button>
            <Button icon="brain" onClick={suggestReply} variant="secondary">
              {suggesting ? "Reading thread..." : "Suggest reply"}
            </Button>
            <Button icon="send" onClick={sendEmail}>
              {sending ? "Sending..." : replySuggestion ? "Approve & send" : "Send email"}
            </Button>
          </>
        }
        stats={[
          {
            label: "Selected contact",
            value: selectedContact?.name || "None",
            helper: selectedContact?.company || "Choose a contact to continue",
          },
          {
            label: "Thread selected",
            value: selectedHistoryEmail ? "Yes" : "No",
            helper: selectedHistoryEmail ? selectedHistoryEmail.direction : "Pick a message from history",
          },
          {
            label: "Reply mode",
            value: replySuggestion ? "Ready" : "Drafting",
            helper: replySuggestion ? "Approve when satisfied" : "AI can generate or suggest",
          },
        ]}
      />

      <section className="workspace-grid compose-grid-clean">
        <Panel
          className="compose-panel-clean"
          subtitle="Operator drafting surface"
          title="Compose"
        >
          <div className="form-stack">
            <label className="field">
              <span>Recipient</span>
              <input
                className="input"
                onChange={(event) =>
                  startTransition(() => setContactSearch(event.target.value))
                }
                placeholder="Search by name, company, or email"
                value={contactSearch}
              />
            </label>

            <div className="contact-picker-grid">
              {visibleContacts.map((contact) => (
                <button
                  className={`picker-card ${selectedContact?.id === contact.id ? "picker-card-active" : ""}`.trim()}
                  key={contact.id}
                  onClick={() => setSelectedContact(contact)}
                  type="button"
                >
                  <Avatar name={contact.name} />
                  <div>
                    <strong>{contact.name}</strong>
                    <span>{contact.company || contact.email}</span>
                  </div>
                </button>
              ))}
            </div>

            {selectedContact ? (
              <div className="selected-contact-banner">
                <Avatar name={selectedContact.name} size="small" />
                <div>
                  <strong>{selectedContact.name}</strong>
                  <span>
                    {selectedContact.email}
                    {selectedContact.company ? ` · ${selectedContact.company}` : ""}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="chip-row">
              {QUICK_MODES.map((mode) => (
                <Tag
                  key={mode.label}
                  onClick={() => {
                    setSubject(mode.subject);
                    setInstructions(mode.instructions);
                  }}
                  tone="accent"
                >
                  {mode.label}
                </Tag>
              ))}
            </div>

            {selectedHistoryEmail ? (
              <div className="reply-brief">
                <div className="reply-brief-head">
                  <div>
                    <p className="eyebrow">Selected thread item</p>
                    <strong>{selectedHistoryEmail.subject}</strong>
                    <span>{formatDateTime(selectedHistoryEmail.timestamp)}</span>
                  </div>
                  <Tag tone="accent">
                    {selectedHistoryEmail.direction}
                  </Tag>
                </div>
                <p className="reply-brief-copy">
                  {selectedHistoryEmail.ai_analysis?.summary ||
                    selectedHistoryEmail.body.slice(0, 220)}
                </p>
              </div>
            ) : null}

            {replySuggestion ? (
              <div className="reply-summary-card">
                <div className="reply-summary-head">
                  <div>
                    <p className="eyebrow">Thread intelligence</p>
                    <strong>{replySuggestion.thread_summary || "AI reviewed the conversation history."}</strong>
                  </div>
                  <Button icon="send" onClick={sendEmail}>
                    {sending ? "Sending..." : "Approve & send"}
                  </Button>
                </div>
                {(replySuggestion.key_points || []).length ? (
                  <div className="reply-points">
                    {replySuggestion.key_points.map((point) => (
                      <div className="reply-point" key={point}>
                        <span className="reply-point-dot" />
                        <p>{point}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <label className="field">
              <span>Subject</span>
              <input
                className="input"
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Re: scaling outbound experiments"
                value={subject}
              />
            </label>

            <div className="compose-note-grid">
              <label className="field">
                <span>Context</span>
                <textarea
                  className="textarea textarea-small"
                  onChange={(event) => setContext(event.target.value)}
                  placeholder="Thread context or notes extracted from previous emails."
                  value={context}
                />
              </label>

              <label className="field">
                <span>Operator note</span>
                <textarea
                  className="textarea textarea-small"
                  onChange={(event) => setInstructions(event.target.value)}
                  placeholder="Add constraints, tone guidance, or what outcome you want from the reply."
                  value={instructions}
                />
              </label>
            </div>

            <label className="field">
              <span>Reply</span>
              <textarea
                className="textarea textarea-tall"
                onChange={(event) => setBody(event.target.value)}
                placeholder="The suggested reply appears here. You can edit before approving and sending."
                value={body}
              />
            </label>
          </div>
        </Panel>

        <div className="side-stack">
          <Panel subtitle="Review before send" title="Preview">
            <div className="email-preview email-preview-clean">
              <div className="email-preview-head">
                <span>To</span>
                <strong>{selectedContact?.email || "No recipient selected"}</strong>
              </div>
              <div className="email-preview-head">
                <span>Subject</span>
                <strong>{subject || "Subject will appear here"}</strong>
              </div>
              <div className="email-preview-body">
                {body || "Your suggested or drafted message will render here."}
              </div>
            </div>
          </Panel>

          <Panel
            subtitle={selectedContact ? "Previous emails for this contact" : "Pick a contact first"}
            title="Conversation"
          >
            {selectedContact ? (
              <div className="context-rail">
                <div className="insight-card insight-card-tight">
                  <p className="eyebrow">AI contact summary</p>
                  <p>
                    {selectedContact.ai_profile?.summary ||
                      "No AI summary yet. Use the contacts page to refresh profile intelligence after more activity."}
                  </p>
                </div>

                {historyLoading ? (
                  <Loader label="Loading email history" />
                ) : history.length ? (
                  <div className="message-stream">
                    {history.map((item) => (
                      <button
                        className={`message-card ${selectedHistoryEmail?.id === item.id ? "message-card-active" : ""}`.trim()}
                        key={item.id}
                        onClick={() => selectHistoryEmail(item)}
                        type="button"
                      >
                        <div className="message-card-top">
                          <span className={`message-direction message-direction-${item.direction}`}>
                            {item.direction}
                          </span>
                          <span>{formatDateTime(item.timestamp)}</span>
                        </div>
                        <strong>{item.subject}</strong>
                        <p>{item.ai_analysis?.summary || item.body.slice(0, 180)}</p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    description="No previous emails exist for this contact yet. The AI can still draft a first-touch message."
                    icon="mail"
                    title="No conversation history"
                  />
                )}
              </div>
            ) : (
              <EmptyState
                description="Choose a recipient to unlock previous emails, context extraction, and reply suggestion."
                icon="contacts"
                title="Recipient not selected"
              />
            )}
          </Panel>
        </div>
      </section>
    </div>
  );
}

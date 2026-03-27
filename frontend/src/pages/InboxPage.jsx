import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import {
  Avatar,
  Button,
  EmailDetailView,
  EmptyState,
  Icon,
  InboxEmailCard,
  Loader,
  PageHeader,
  Skeleton,
  StatusPill,
  Tag,
} from "../components/ui";
import { useToast } from "../components/ToastProvider";

const FILTER_TABS = ["All", "Received", "Sent"];

export function InboxPage() {
  const { pushToast } = useToast();

  const [emails, setEmails] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [selectedEmail, setSelectedEmail] = useState(null);
  const [filter, setFilter] = useState("All");

  // Reply state
  const [replyLoading, setReplyLoading] = useState(false);
  const [suggestedReply, setSuggestedReply] = useState(null);
  const [sending, setSending] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [emailsData, contactsData] = await Promise.all([
        api("/api/emails"),
        api("/api/contacts"),
      ]);
      const emailsList = Array.isArray(emailsData) ? emailsData : emailsData.emails || [];
      const contactsList = Array.isArray(contactsData) ? contactsData : contactsData.contacts || [];
      // Sort by timestamp descending
      emailsList.sort((a, b) => {
        const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
        const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
        return tb - ta;
      });
      setEmails(emailsList);
      setContacts(contactsList);
    } catch (err) {
      pushToast(err.message || "Failed to load inbox", "error");
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const syncInbox = async () => {
    setSyncing(true);
    try {
      await api("/api/emails/sync-inbox", { method: "POST" });
      pushToast("Inbox synced successfully", "success");
      await loadData();
    } catch (err) {
      pushToast(err.message || "Sync failed", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleSelectEmail = (email) => {
    setSelectedEmail(email);
    setSuggestedReply(null);
  };

  const handleSuggestReply = async () => {
    if (!selectedEmail) return;
    const emailId = selectedEmail.id || selectedEmail._id;
    setReplyLoading(true);
    setSuggestedReply(null);
    try {
      const result = await api(`/api/emails/${emailId}/reply`, { method: "POST" });
      const reply = result.suggested_reply || result.reply || result.body || "";
      setSuggestedReply(reply);
      pushToast("Reply suggestion ready", "success");
    } catch (err) {
      pushToast(err.message || "Failed to generate reply", "error");
    } finally {
      setReplyLoading(false);
    }
  };

  const handleApproveSend = async (body) => {
    if (!selectedEmail) return;
    const contactId = selectedEmail.contact_id;
    const subject = `Re: ${selectedEmail.subject || ""}`.replace(/^Re: Re: /i, "Re: ");

    setSending(true);
    try {
      await api("/api/emails/send", {
        method: "POST",
        body: JSON.stringify({ contact_id: contactId, subject, body }),
      });
      pushToast("Reply sent successfully!", "success");
      setSuggestedReply(null);
      await loadData();
    } catch (err) {
      pushToast(err.message || "Failed to send reply", "error");
    } finally {
      setSending(false);
    }
  };

  // Build contact lookup map
  const contactMap = {};
  contacts.forEach((c) => {
    const id = c.id || c._id;
    if (id) contactMap[id] = c;
  });

  const getContactName = (email) => {
    const cid = email.contact_id;
    if (cid && contactMap[cid]) return contactMap[cid].name;
    if (email.direction === "received") return email.from_address || "Unknown";
    return email.to_address || "Unknown";
  };

  // Filter emails
  const filteredEmails = emails.filter((e) => {
    if (filter === "Received") return e.direction === "received";
    if (filter === "Sent") return e.direction === "sent";
    return true;
  });

  const stats = [
    { label: "Total", value: emails.length },
    { label: "Received", value: emails.filter((e) => e.direction === "received").length },
    { label: "Sent", value: emails.filter((e) => e.direction === "sent").length },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Communications"
        title="Inbox"
        description="All email threads — received and sent — powered by AI analysis."
        actions={
          <Button
            icon="sync"
            variant="secondary"
            onClick={syncInbox}
            busy={syncing}
          >
            {syncing ? "Syncing..." : "Sync Now"}
          </Button>
        }
        stats={stats}
      />

      {loading ? (
        <div className="surface">
          <Loader label="Loading inbox..." />
        </div>
      ) : (
        <div className="inbox-grid">
          {/* Left Panel — Email List */}
          <div className="inbox-panel">
            <div className="inbox-header">
              <h4 style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-strong)", fontFamily: "'Space Grotesk', sans-serif" }}>
                {filteredEmails.length} {filter === "All" ? "emails" : filter.toLowerCase()}
              </h4>
              <div className="chip-row-tight">
                {FILTER_TABS.map((tab) => (
                  <button
                    key={tab}
                    className={`chip ${filter === tab ? "chip-active" : ""}`}
                    onClick={() => setFilter(tab)}
                    type="button"
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {filteredEmails.length === 0 ? (
              <EmptyState
                icon="inbox"
                title="No emails"
                description={
                  filter === "All"
                    ? "Your inbox is empty. Try syncing to pull in new messages."
                    : `No ${filter.toLowerCase()} emails found.`
                }
                action={
                  filter === "All" ? (
                    <Button variant="secondary" icon="sync" onClick={syncInbox} busy={syncing}>
                      Sync Inbox
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div style={{ flex: 1, overflowY: "auto" }}>
                {filteredEmails.map((email) => {
                  const id = email.id || email._id;
                  const selectedId = selectedEmail?.id || selectedEmail?._id;
                  const contactName = getContactName(email);
                  return (
                    <div key={id}>
                      {/* Contact name label */}
                      {contactName && (
                        <div
                          style={{
                            padding: "6px 20px 0",
                            fontSize: "0.7rem",
                            color: "var(--muted)",
                            fontWeight: 600,
                            textTransform: "uppercase",
                            letterSpacing: "0.06em",
                          }}
                        >
                          {contactName}
                        </div>
                      )}
                      <InboxEmailCard
                        email={email}
                        active={id === selectedId}
                        onClick={() => handleSelectEmail(email)}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Panel — Email Detail */}
          <div className="email-detail-panel">
            {selectedEmail ? (
              <EmailDetailView
                email={selectedEmail}
                onReply={handleSuggestReply}
                replyLoading={replyLoading}
                suggestedReply={suggestedReply}
                onApproveSend={handleApproveSend}
                sending={sending}
              />
            ) : (
              <EmptyState
                icon="mail"
                title="Select an email"
                description="Click on any email in the list to view its content and AI analysis."
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

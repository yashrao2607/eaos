import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatRelativeTime, toTitleCase } from "../api";
import { useToast } from "../components/ToastProvider";
import {
  Avatar,
  Button,
  EmptyState,
  Loader,
  MetricCard,
  PageHeader,
  Panel,
  Progress,
  StatusPill,
} from "../components/ui";

function activityLabel(action) {
  const mapping = {
    email_sent: "Email sent",
    campaign_email_sent: "Campaign launch",
    inbox_sync: "Inbox sync",
  };
  return mapping[action] || toTitleCase(action);
}

export function DashboardPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const loadOverview = async () => {
    try {
      const data = await api("/api/dashboard/overview");
      setOverview(data);
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const syncInbox = async () => {
    setSyncing(true);
    try {
      const result = await api("/api/emails/sync-inbox", { method: "POST" });
      pushToast(`Synced ${result.synced} new emails`, "success");
      await loadOverview();
    } catch (error) {
      pushToast(error.message, "error");
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return <Loader label="Loading operator dashboard" />;
  }

  const stats = overview?.stats || {};
  const recentActivity = overview?.recent_activity || [];
  const topContacts = overview?.top_contacts || [];
  const memoryLogs = overview?.memory_logs || [];
  const campaignAnalytics = overview?.campaign_analytics || [];

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Founder Mode"
        title="Run outreach like a product team, not a spreadsheet."
        description="Track response quality, operate from real contact intelligence, and launch high-signal campaigns from one AI-native workspace."
        actions={
          <>
            <Button href="/compose" icon="send">
              Compose now
            </Button>
            <Button
              icon="sync"
              onClick={syncInbox}
              variant="secondary"
            >
              {syncing ? "Syncing..." : "Sync inbox"}
            </Button>
          </>
        }
        stats={[
          {
            label: "Response surface",
            value: `${stats.emails_received || 0} inbound`,
            helper: "Realtime inbox intelligence",
          },
          {
            label: "Campaign volume",
            value: `${stats.campaigns_total || 0} plays`,
            helper: "Drafts to launch-ready sequences",
          },
          {
            label: "Contact graph",
            value: `${stats.contacts || 0} records`,
            helper: "Scored and AI-profiled",
          },
        ]}
      />

      <section className="metric-grid reveal reveal-delay-1">
        <MetricCard
          accent="cyan"
          helper="People ready for outreach"
          icon="contacts"
          label="Contacts"
          value={(stats.contacts || 0).toLocaleString()}
        />
        <MetricCard
          accent="lime"
          helper="Executed via Gmail"
          icon="send"
          label="Emails sent"
          value={(stats.emails_sent || 0).toLocaleString()}
        />
        <MetricCard
          accent="violet"
          helper="Captured from inbox sync"
          icon="mail"
          label="Emails received"
          value={(stats.emails_received || 0).toLocaleString()}
        />
        <MetricCard
          accent="amber"
          helper="Drafted or launched sequences"
          icon="campaigns"
          label="Campaigns"
          value={(stats.campaigns_total || 0).toLocaleString()}
        />
      </section>

      <section className="dashboard-grid">
        <Panel
          className="span-2"
          subtitle="Performance by campaign"
          title="Operating pulse"
        >
          {campaignAnalytics.length ? (
            <div className="stack-list">
              {campaignAnalytics.map((campaign) => {
                const rate = Number(campaign.reply_rate || 0);
                return (
                  <div key={campaign._id} className="line-item">
                    <div className="line-copy">
                      <div>
                        <strong>{campaign.name}</strong>
                        <span>{campaign.emails_sent || 0} emails delivered</span>
                      </div>
                      <StatusPill status={campaign.status} />
                    </div>
                    <div className="line-metrics">
                      <Progress value={rate} />
                      <div className="inline-metrics">
                        <span>{rate.toFixed(1)}% reply rate</span>
                        <span>{campaign.replies || 0} replies</span>
                        <span>{campaign.conversions || 0} conversions</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              action={<Button href="/campaigns" icon="rocket">Create campaign</Button>}
              description="No campaigns have been launched yet. Start with a targeted audience and let the AI personalize each message."
              icon="rocket"
              title="Campaign analytics will appear here"
            />
          )}
        </Panel>

        <Panel
          subtitle="Highest AI engagement scores"
          title="Top contacts"
        >
          {topContacts.length ? (
            <div className="stack-list compact-list">
              {topContacts.map((contact) => (
                <Link className="contact-mini" key={contact.id} to="/contacts">
                  <Avatar name={contact.name} size="small" />
                  <div className="contact-mini-copy">
                    <strong>{contact.name}</strong>
                    <span>{contact.company || contact.email}</span>
                  </div>
                  <div className="contact-mini-score">
                    <strong>{Math.round(contact.ai_profile?.engagement_score || 0)}%</strong>
                    <span>{Math.round((contact.ai_profile?.response_probability || 0) * 100)}% reply</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              action={<Button href="/contacts" icon="plus">Add contacts</Button>}
              description="Once contacts are added and profiled, this panel will surface the strongest response opportunities."
              icon="contacts"
              title="No high-signal contacts yet"
            />
          )}
        </Panel>
      </section>

      <section className="dashboard-grid">
        <Panel
          className="span-2"
          subtitle="Latest system actions"
          title="Recent activity"
        >
          {recentActivity.length ? (
            <div className="activity-table">
              <div className="activity-row activity-head">
                <span>Action</span>
                <span>Recipient</span>
                <span>Status</span>
                <span>Time</span>
              </div>
              {recentActivity.map((log, index) => (
                <div className="activity-row" key={`${log.timestamp}-${index}`}>
                  <strong>{activityLabel(log.action)}</strong>
                  <span className="mono">{log.recipient}</span>
                  <StatusPill status={log.status} />
                  <span>{formatRelativeTime(log.timestamp)}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              description="Sync the inbox or send a message to start generating activity logs."
              icon="activity"
              title="No recent activity"
            />
          )}
        </Panel>

        <Panel
          subtitle="Memory from recent inbound conversations"
          title="AI memory log"
        >
          {memoryLogs.length ? (
            <div className="stack-list compact-list">
              {memoryLogs.map((log) => (
                <div className="memory-card" key={log.id}>
                  <div className="memory-topline">
                    <StatusPill status={log.sentiment} />
                    <span>{formatRelativeTime(log.timestamp)}</span>
                  </div>
                  <strong>{log.interaction_summary}</strong>
                  <p>{log.recommended_action}</p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              description="Incoming email analysis will build a lightweight memory layer for every known contact."
              icon="brain"
              title="No memory logs yet"
            />
          )}
        </Panel>
      </section>
    </div>
  );
}

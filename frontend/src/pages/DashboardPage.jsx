import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  MessageCircle,
  ShieldCheck,
  Users,
  Copy,
  Link2,
  RefreshCw,
  Check,
} from 'lucide-react';
import { useAuth } from '../features/auth/useAuth';
import { api } from '../lib/api';

export default function DashboardPage() {
  const { user } = useAuth();

  const [invite, setInvite] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inviteError, setInviteError] = useState('');

  const roleText = {
    student: 'Your books, lessons, and AI tutor are ready when you are.',
    parent: 'Keep track of your linked learners and their learning journey.',
    admin: 'Manage the learning platform and its AI tutor configuration.',
  };

  const cards = {
    student: [
      { title: 'Explore curriculum', description: 'Browse your available grades, books, and lessons.', to: '/curriculum', icon: BookOpen },
      { title: 'Meet your AI tutor', description: 'Continue learning with your virtual tutor.', to: '/tutor', icon: MessageCircle },
    ],
    parent: [
      { title: 'Family workspace', description: 'View your linked children and family tools.', to: '/family', icon: Users },
    ],
    admin: [
      { title: 'Administration', description: 'Open the administration workspace.', to: '/admin', icon: ShieldCheck },
    ],
  };

  async function generateInvite() {
    setGenerating(true);
    setInviteError('');
    setCopied(false);

    try {
      const result = await api('/family/invites', {
        method: 'POST',
      });

      if (!result?.code || !result?.expires_at) {
        throw new Error('The server returned an invalid invite response.');
      }

      setInvite(result);
    } catch (err) {
      setInviteError(err.message || 'Unable to generate an invite code.');
    } finally {
      setGenerating(false);
    }
  }

  async function copyInviteCode() {
    if (!invite?.code) return;

    try {
      await navigator.clipboard.writeText(invite.code);
      setCopied(true);
    } catch {
      setInviteError('Clipboard access failed. Please copy the code manually.');
    }
  }

  const expiry = invite?.expires_at
    ? new Date(invite.expires_at).toLocaleString()
    : '';

  return (
    <>
      <div className="welcome-panel">
        <div>
          <span className="eyebrow">YOUR DASHBOARD</span>
          <h2>Welcome{user?.full_name ? `, ${user.full_name}` : ''}.</h2>
          <p>{roleText[user?.role] || 'Welcome to your learning workspace.'}</p>
        </div>
        <div className="welcome-icon"><BookOpen size={34} /></div>
      </div>

      {user?.role === 'student' && (
        <section className="student-invite-panel">
          <div className="student-invite-heading">
            <div className="student-invite-icon">
              <Link2 size={23} />
            </div>
            <div>
              <span className="eyebrow">FAMILY CONNECTION</span>
              <h3>Link your parent account</h3>
              <p>
                Generate an invite code and share it with your parent so they
                can connect their account to yours.
              </p>
            </div>
          </div>

          {invite && (
            <div className="student-invite-code">
              <span className="eyebrow">YOUR INVITE CODE</span>
              <div className="invite-code-value">{invite.code}</div>
              <button
                type="button"
                className="secondary-button invite-copy-button"
                onClick={copyInviteCode}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Copied' : 'Copy code'}
              </button>
              <p className="invite-expiry">
                Expires: {expiry}
              </p>
            </div>
          )}

          {inviteError && (
            <p className="error-message" role="alert">{inviteError}</p>
          )}

          <button
            type="button"
            className="primary-button student-invite-generate"
            onClick={generateInvite}
            disabled={generating}
          >
            <RefreshCw size={16} />
            {generating
              ? 'Generating code…'
              : invite
                ? 'Generate a new code'
                : 'Generate parent invite code'}
          </button>

          <p className="student-invite-note">
            Each code is valid for 48 hours. Your parent can enter it in their
            Family Workspace.
          </p>
        </section>
      )}

      <div className="section-heading">
        <div>
          <span className="eyebrow">GET STARTED</span>
          <h2>Your workspace</h2>
        </div>
      </div>

      <div className="feature-grid">
        {(cards[user?.role] || []).map(({ title, description, to, icon: Icon }) => (
          <Link className="feature-card" to={to} key={to}>
            <span className="feature-icon"><Icon size={23} /></span>
            <h3>{title}</h3>
            <p>{description}</p>
            <span className="card-link">Open workspace →</span>
          </Link>
        ))}
      </div>
    </>
  );
}

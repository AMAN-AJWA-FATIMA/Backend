import { useAuth } from '../features/auth/useAuth';

export default function RoleWorkspacePage() {
  const { user } = useAuth();

  const isAdmin = user?.role === 'admin';

  return (
    <div className="content-section">
      <span className="eyebrow">{isAdmin ? 'PLATFORM MANAGEMENT' : 'FAMILY WORKSPACE'}</span>
      <h2>{isAdmin ? 'Administration' : 'Family workspace'}</h2>
      <p className="muted">
        {isAdmin
          ? 'The existing backend administration APIs will power avatar management, gesture testing, and local model configuration.'
          : 'This area will show only children linked to your parent account.'}
      </p>
      <div className="implementation-note">
        This page is an integration placeholder, not a completed admin or parent feature.
        Existing permissions and backend role checks remain authoritative.
      </div>
    </div>
  );
}

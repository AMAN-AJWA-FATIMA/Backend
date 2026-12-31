import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { GraduationCap, Moon, Sun, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../features/auth/useAuth';
import { api } from '../lib/api';
import { useTheme } from '../features/theme/useTheme';

export default function RegisterPage() {
  const { user, loading, register, login } = useAuth();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const [role, setRole] = useState('student');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [gradeId, setGradeId] = useState('');
  const [school, setSchool] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [grades, setGrades] = useState([]);
  const [accountCreated, setAccountCreated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [examDate, setExamDate] = useState('');
  const [parentPhone, setParentPhone] = useState('');

  useEffect(() => {
    let active = true;

    api('/curriculum/grades', {}, false)
      .then((result) => {
        if (active) {
          setGrades(result.items || []);
        }
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load grade options.');
      });

    return () => {
      active = false;
    };
  }, []);

  if (!loading && user && !accountCreated) {
  return <Navigate to="/dashboard" replace />;
}

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!accountCreated && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);

    try {
      if (!accountCreated) {
  await register({
    full_name: fullName.trim(),
    email: email.trim().toLowerCase(),
    password,
    role,
  });
  setAccountCreated(true);
}

await login(email.trim(), password);

      if (role === 'student') {
        if (!gradeId) {
          throw new Error('Select your grade to complete your student profile.');
        }

        await api('/profiles/student', {
          method: 'POST',
          body: JSON.stringify({
            name: fullName.trim(),
            grade_id: gradeId,
            school: school.trim() || null,
            date_of_birth: dateOfBirth || null,
            exam_date: examDate || null,
          }),
        });
      } else {
        await api('/profiles/parent', {
          method: 'POST',
          body: JSON.stringify({
            name: fullName.trim(),
            phone: parentPhone.trim() || null,
          }),
        });
      }

      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration could not be completed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-decoration decoration-one" />
      <div className="auth-decoration decoration-two" />

      <button
        type="button"
        className="theme-toggle auth-theme-toggle"
        onClick={toggleTheme}
        aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
      >
        {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
        <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
      </button>

      <section className="auth-card register-card">
        <div className="auth-brand">
          <GraduationCap size={28} />
          LearnSpace
        </div>

        <span className="eyebrow">CREATE YOUR ACCOUNT</span>
        <h1>Start your learning journey.</h1>
        <p className="muted">
          Create a student or parent account to access your workspace.
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          {!accountCreated && (
            <>
              <label htmlFor="register-role">Account type</label>
              <select
                id="register-role"
                value={role}
                onChange={(event) => setRole(event.target.value)}
              >
                <option value="student">Student</option>
                <option value="parent">Parent</option>
              </select>

              <label htmlFor="register-name">Full name</label>
              <input
                id="register-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                maxLength={100}
                required
              />

              <label htmlFor="register-email">Email address</label>
              <input
                id="register-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />

              <label htmlFor="register-password">Password</label>
              <div className="password-input-wrap">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
                <button
                  type="button"
                  className="password-visibility-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              <label htmlFor="register-confirm-password">Confirm password</label>
              <div className="password-input-wrap">
                <input
                  id="register-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  aria-invalid={Boolean(confirmPassword && password !== confirmPassword)}
                />
                <button
                  type="button"
                  className="password-visibility-toggle"
                  onClick={() => setShowConfirmPassword((visible) => !visible)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {role === 'student' && (
                <>
                  <label htmlFor="register-grade">Grade</label>
                  <select
                    id="register-grade"
                    value={gradeId}
                    onChange={(event) => setGradeId(event.target.value)}
                    required
                  >
                    <option value="">Choose your grade</option>
                    {grades.map((grade) => (
                      <option key={grade.id} value={grade.id}>
                        {grade.name}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="register-school">School (optional)</label>
                  <input
                    id="register-school"
                    value={school}
                    onChange={(event) => setSchool(event.target.value)}
                    maxLength={200}
                  />

                  <label htmlFor="register-dob">Date of birth (optional)</label>
                  <input
                    id="register-dob"
                    type="date"
                    value={dateOfBirth}
                    onChange={(event) => setDateOfBirth(event.target.value)}
                  />

                  <label htmlFor="register-exam-date">Exam date (optional)</label>
                  <input
                    id="register-exam-date"
                    type="date"
                    value={examDate}
                    onChange={(event) => setExamDate(event.target.value)}
                  />

                </>
              )}
                  {role === 'parent' && (
                    <>
                      <label htmlFor="register-parent-phone">
                        Phone number (optional)
                      </label>
                      <input
                        id="register-parent-phone"
                        type="tel"
                        value={parentPhone}
                        onChange={(event) => setParentPhone(event.target.value)}
                        autoComplete="tel"
                        maxLength={30}
                      />
                    </>
                  )}
            </>
          )}

          {accountCreated && (
            <p className="success-message">
              Your account has been created. Complete your profile below to
              finish registration.
            </p>
          )}

          {error && <p className="error-message" role="alert">{error}</p>}

          <button className="primary-button" disabled={submitting}>
            {submitting
              ? 'Creating account…'
              : accountCreated
                ? 'Complete profile'
                : 'Create account'}
          </button>
        </form>

        <p className="auth-footnote">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  );
}

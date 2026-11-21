import { useState, useRef } from 'react';
import { submitPublicRegistration } from '../api/newcomers';
import { IntakeFormFields, EMPTY_INTAKE_VALUES, intakeFullName, type IntakeFormValues } from './newcomers/IntakeFormFields';
import { Button } from '../components/ui/Button';
import logoBadge from '../assets/logo-badge.png';

/**
 * The real, working public self-registration form the QR code points
 * to , deliberately outside the authenticated app shell entirely (no
 * sidebar, no login required). Confirmed: Bahrain-only, no location
 * picker needed.
 */
export function PublicRegistrationPage() {
  const [values, setValues] = useState<IntakeFormValues>(EMPTY_INTAKE_VALUES);
  const [website, setWebsite] = useState(''); // honeypot
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formLoadedAt = useRef(new Date().toISOString());

  /** P10: each phone is counted by itself, not the shared church Wi-Fi. */
  function deviceId() {
    try {
      let id = localStorage.getItem('dclm_device');
      if (!id) { id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; localStorage.setItem('dclm_device', id); }
      return id;
    } catch { return ''; }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // first_name/last_name exist only in the form; the API takes a
      // single `name`, so they are joined and removed here.
      const { first_name: _f, last_name: _l, ...rest } = values;
      await submitPublicRegistration({
        ...rest, name: intakeFullName(values),
        meeting_attended: values.meeting_attended || null,
        website, form_loaded_at: formLoadedAt.current, device_id: deviceId(),
        // The location this QR code was made for, so the visitor lands in
        // that location's pipeline. The server checks it exists.
        ...(new URLSearchParams(window.location.search).get('location')
          ? { location: new URLSearchParams(window.location.search).get('location') } : {}),
      });
      setSubmitted(true);
    } catch (err: any) {
      // Say what to fix when the server names a box (20 November 2026), so
      // a visitor can correct it rather than being sent to the welcome desk.
      const data = err?.response?.data ?? {};
      const fix: [string, string][] = [
        ['name', 'Please enter your name.'],
        ['email', 'Please check the email address, for example name@gmail.com.'],
        ['phone', 'Please check the phone number. It can be up to 30 characters.'],
        ['address', 'Please shorten the address.'],
        ['city_governorate', 'Please shorten the city or governorate.'],
        ['invited_by_name', 'Please shorten the name of who invited you.'],
        ['meeting_attended', 'Please choose the meeting again.'],
        ['gender', 'Please choose Male or Female again.'],
        ['age_group', 'Please choose the age group again.'],
      ];
      const named = fix.find(([k]) => k in data);
      if (err?.response?.status === 429) {
        setError('This phone has already sent 5 forms today. Please see a leader at the welcome desk, who can add you.');
      } else if (named) {
        setError(named[1]);
      } else if (!err?.response) {
        setError('The form could not reach the church system. Check your internet connection and press Submit again.');
      } else {
        setError("We couldn't process your submission. Please see a leader at the welcome desk.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="login-screen">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <img className="login-logo" src={logoBadge} alt="DCLM Bahrain" />
          <h2>Thank you!</h2>
          <p className="login-sub">Someone from our team will be in touch soon. We're glad you're here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="login-screen">
      <div className="login-card" style={{ maxWidth: 480 }}>
        <img className="login-logo" src={logoBadge} alt="DCLM Bahrain" />
        <h2>Welcome! We're so glad you're here.</h2>
        <p className="login-sub">
          Tell us a little about yourself so we can stay connected and support you.
        </p>

        <form onSubmit={handleSubmit}>
          <IntakeFormFields values={values} onChange={setValues} publicForm />

          {/* Honeypot , hidden from real visitors, a bot reading the DOM may still fill it */}
          <div style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }} aria-hidden="true">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off"
              value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          {error && <p role="alert" style={{ color: 'var(--red)', fontSize: '.85rem', margin: '4px 0 14px' }}>{error}</p>}

          <Button type="submit" disabled={submitting} style={{ width: '100%', justifyContent: 'center' }}>
            {submitting ? 'Submitting…' : 'Submit'}
          </Button>
        </form>
      </div>
    </div>
  );
}

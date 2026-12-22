import React, { useEffect, useRef, useState } from 'react';
import { Delete, Eye, EyeOff, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AuthState, submitPin } from '../lib/auth';
import { AuroraOrb } from './AuroraOrb';

interface PinGateProps {
  authState: AuthState;
  onUnlocked: (nextState: AuthState) => void;
  onRetryStatus: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const;

export const PinGate: React.FC<PinGateProps> = ({
  authState,
  onUnlocked,
  onRetryStatus,
}) => {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [remember, setRemember] = useState(true);
  const [showKeypad, setShowKeypad] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [shake, setShake] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [authState.status]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 450);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting || cooldown > 0 || !pin.trim()) return;

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await submitPin(pin, remember);
      if (res.ok) {
        setPin('');
        onUnlocked({
          status: 'unlocked',
          serverKeys: res.serverKeys || { gemini: false, tavily: false },
          expiresAt: res.expiresAt ?? null,
        });
        return;
      }

      triggerShake();
      setPin('');
      setErrorMsg(res.error || 'Incorrect PIN.');
      if (res.retryAfterSeconds && res.retryAfterSeconds > 0) {
        setCooldown(res.retryAfterSeconds);
      }
      inputRef.current?.focus();
    } catch {
      triggerShake();
      setErrorMsg('Unable to reach Aurora authentication endpoint.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePadClick = (key: (typeof KEYPAD_KEYS)[number]) => {
    if (submitting || cooldown > 0) return;
    if (key === 'clear') {
      setPin('');
      return;
    }
    if (key === 'back') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    setPin((prev) => (prev.length < 32 ? prev + key : prev));
  };

  const isUnconfigured = authState.status === 'unconfigured';
  const isOfflineBlocked = authState.status === 'offline-blocked';

  return (
    <div className="aurora-shell" data-activity={submitting ? 'researching' : 'idle'}>
      <div className="aurora-ambient-aura" aria-hidden="true" />

      <div className="pin-gate-viewport">
        <div className={`pin-gate-card ${shake ? 'pin-shake' : ''}`}>
          <div className="pin-gate-header">
            <AuroraOrb size="lg" state={submitting ? 'thinking' : 'idle'} />
            <div className="pin-gate-badge">
              <Lock size={12} />
              <span>Protected Aurora Workspace</span>
            </div>
            <h1 className="pin-gate-title">
              {isUnconfigured
                ? 'Server PIN Not Set'
                : isOfflineBlocked
                  ? 'Authentication Unavailable'
                  : 'Enter Access PIN'}
            </h1>
            <p className="pin-gate-sub">
              {isUnconfigured
                ? 'This deployment is locked until an owner PIN is configured in Vercel.'
                : isOfflineBlocked
                  ? 'Aurora requires the /api/auth serverless gate in production.'
                  : 'Private AuroraAI & Deep Research workspace. Enter your PIN to unlock.'}
            </p>
          </div>

          {isUnconfigured || isOfflineBlocked ? (
            <div className="pin-setup-box">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: 'var(--accent-warm-soft)' }}>
                <ShieldAlert size={16} />
                <span>Vercel Setup Required</span>
              </div>
              <ol className="pin-setup-steps">
                <li>Open your project in <strong>Vercel Dashboard → Settings → Environment Variables</strong>.</li>
                <li>Add <code>AURORA_PIN</code> (your secret PIN) and optionally <code>GEMINI_API_KEY</code>.</li>
                <li>Redeploy the project, then refresh this page.</li>
              </ol>
              <button type="button" className="btn-primary" onClick={onRetryStatus} style={{ width: '100%' }}>
                Re-check Status
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="pin-form">
              <div className="pin-input-wrap">
                <input
                  ref={inputRef}
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
                  className="pin-input"
                  placeholder="Enter PIN..."
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  disabled={submitting || cooldown > 0}
                  aria-label="Access PIN"
                />
                <button
                  type="button"
                  className="pin-eye-btn"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {pin.length > 0 && (
                <div className="pin-dots-row" aria-hidden="true">
                  {Array.from({ length: Math.min(pin.length, 12) }).map((_, i) => (
                    <span key={i} className="pin-dot" />
                  ))}
                </div>
              )}

              {errorMsg && (
                <div className="pin-error" role="alert">
                  {cooldown > 0
                    ? `Too many failed attempts. Try again in ${cooldown}s.`
                    : errorMsg}
                </div>
              )}

              <div className="pin-options-row">
                <label className="checkbox-row" style={{ fontSize: 'calc(12.5px * var(--text-scale))' }}>
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                  <span>Remember this device (7 days)</span>
                </label>

                <button
                  type="button"
                  className="pin-keypad-toggle"
                  onClick={() => setShowKeypad((v) => !v)}
                >
                  {showKeypad ? 'Hide Keypad' : 'Keypad'}
                </button>
              </div>

              {showKeypad && (
                <div className="pin-keypad" aria-label="Numeric keypad">
                  {KEYPAD_KEYS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`pin-key ${k === 'clear' || k === 'back' ? 'util' : ''}`}
                      onClick={() => handlePadClick(k)}
                      disabled={submitting || cooldown > 0}
                    >
                      {k === 'back' ? <Delete size={16} /> : k === 'clear' ? 'CLR' : k}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="submit"
                className="warm-cta-pill pin-submit-btn"
                disabled={submitting || cooldown > 0 || !pin.trim()}
              >
                <ShieldCheck size={16} />
                <span>
                  {submitting
                    ? 'Verifying...'
                    : cooldown > 0
                      ? `Locked (${cooldown}s)`
                      : 'Unlock Aurora'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

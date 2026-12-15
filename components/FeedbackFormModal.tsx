import React, { useState, useEffect, useCallback } from 'react';
import { type User } from 'firebase/auth';
import {
  X,
  ClipboardList,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  AlertCircle,
  Loader2,
  Send,
  Inbox,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { initAuth, googleSignIn, getAccessToken, clearAccessToken, logout, isEmbeddedIframe } from '../utils/googleAuth';

interface FeedbackFormModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface DeployedFormInfo {
  formId: string;
  title: string;
  description: string;
  responderUri: string;
  editUrl: string;
  published?: boolean;
  questionCount?: number;
}

interface FormResponseItem {
  responseId: string;
  submittedAt: string;
  answers: Array<{
    questionId: string;
    question: string;
    values: string[];
  }>;
}

const DEPLOYED_FORM_STORAGE_KEY = 'slicer3d_deployed_google_form_v1';

export const FeedbackFormModal: React.FC<FeedbackFormModalProps> = ({ isOpen, onClose }) => {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isPopupBlocked, setIsPopupBlocked] = useState(false);

  // Deployer configuration
  const [formTitle, setFormTitle] = useState('Slicer 3D — Feedback & Feature Recommendations');
  const [formDescription, setFormDescription] = useState(
    'Share your experience with Slicer 3D (3D-to-2D slicing, auto-nesting, holding tabs, interlocking joints, and CAM exports) and tell us what improvements you want next.'
  );
  const [includeCamQuestions, setIncludeCamQuestions] = useState(true);

  // Deployed form & responses state
  const [deployedForm, setDeployedForm] = useState<DeployedFormInfo | null>(() => {
    try {
      const raw = localStorage.getItem(DEPLOYED_FORM_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as DeployedFormInfo;
    } catch {
      // Ignore corrupt storage
    }
    return null;
  });
  const [manualFormId, setManualFormId] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'deploy' | 'responses'>('deploy');
  const [showDeployConfirm, setShowDeployConfirm] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);
  const [isLoadingResponses, setIsLoadingResponses] = useState(false);
  const [responses, setResponses] = useState<FormResponseItem[]>([]);
  const [hasLoadedResponses, setHasLoadedResponses] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      if (deployedForm) {
        localStorage.setItem(DEPLOYED_FORM_STORAGE_KEY, JSON.stringify(deployedForm));
      } else {
        localStorage.removeItem(DEPLOYED_FORM_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [deployedForm]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    setIsPopupBlocked(false);
    setError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
      }
    } catch (err: unknown) {
      console.error('Google Sign-In error:', err);
      const code = (err as { code?: string })?.code;
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (code === 'auth/popup-blocked-in-iframe' || code === 'auth/popup-blocked') {
        setIsPopupBlocked(true);
        setAuthNotice(
          'Your browser blocked the Google Sign-In pop-up. Allow pop-ups for this site in your address bar, or open Slicer 3D in a full browser tab to sign in without pop-ups.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthNotice('Sign-in window was closed before finishing. Click Sign in with Google to try again.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthNotice(
          `This domain (${typeof window !== 'undefined' ? window.location.hostname : 'preview'}) is not yet authorized for Google Sign-In.`
        );
      } else {
        setAuthNotice(msg);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setResponses([]);
    setHasLoadedResponses(false);
  };

  const handleAuthExpired = () => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice('Your Google session expired. Please sign in again to continue.');
  };

  const handleConfirmDeployForm = async () => {
    const activeToken = token || getAccessToken();
    if (!activeToken) {
      handleAuthExpired();
      setShowDeployConfirm(false);
      return;
    }

    setShowDeployConfirm(false);
    setIsDeploying(true);
    setError(null);

    try {
      const res = await fetch('/api/forms/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({
          title: formTitle,
          description: formDescription,
          includeCamQuestions,
        }),
      });

      const data = await res.json();
      if (res.status === 401) {
        handleAuthExpired();
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || 'Failed to deploy Google Form.');
      }

      setDeployedForm(data as DeployedFormInfo);
      setResponses([]);
      setHasLoadedResponses(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to deploy Google Form.');
    } finally {
      setIsDeploying(false);
    }
  };

  const fetchResponses = useCallback(async (targetFormId?: string) => {
    const id = (targetFormId || deployedForm?.formId || '').trim();
    const activeToken = token || getAccessToken();
    if (!id || !activeToken) {
      if (!activeToken) handleAuthExpired();
      return;
    }

    setIsLoadingResponses(true);
    setError(null);

    try {
      const res = await fetch(`/api/forms/${encodeURIComponent(id)}/responses`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const data = await res.json();
      if (res.status === 401) {
        handleAuthExpired();
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || 'Could not load responses.');
      }
      setResponses(Array.isArray(data.responses) ? data.responses : []);
      setHasLoadedResponses(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not fetch form responses.');
    } finally {
      setIsLoadingResponses(false);
    }
  }, [deployedForm?.formId, token]);

  const handleLoadExistingForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualFormId.trim();
    const activeToken = token || getAccessToken();
    if (!trimmed || !activeToken) return;

    setIsDeploying(true);
    setError(null);
    try {
      const res = await fetch(`/api/forms/${encodeURIComponent(trimmed)}`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const data = await res.json();
      if (res.status === 401) {
        handleAuthExpired();
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || 'Could not find Google Form with that ID.');
      }
      setDeployedForm({
        formId: data.formId,
        title: data.title,
        description: data.description,
        responderUri: data.responderUri,
        editUrl: data.editUrl,
        questionCount: Array.isArray(data.items) ? data.items.length : undefined,
      });
      setManualFormId('');
      setActiveSubTab('responses');
      await fetchResponses(data.formId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load form.');
    } finally {
      setIsDeploying(false);
    }
  };

  const handleCopyResponderLink = async () => {
    if (!deployedForm?.responderUri) return;
    try {
      await navigator.clipboard.writeText(deployedForm.responderUri);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setError('Could not copy to clipboard automatically. Please select and copy the URL manually.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-purple-600/20 border border-purple-500/40 text-purple-300">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Google Forms Feedback & Recommendations</h2>
              <p className="text-xs text-slate-400">
                Deploy a live Google Form to your account and track user recommendations
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close feedback modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {isCheckingAuth ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
              <p className="text-sm text-slate-400">Checking Google connection...</p>
            </div>
          ) : needsAuth ? (
            <div className="py-6 px-4 bg-slate-950/60 border border-slate-800 rounded-2xl text-center space-y-5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h3 className="text-lg font-bold text-white">Connect Google Forms</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Sign in with Google to create and publish a live Slicer 3D feedback &amp; recommendations form directly in your Google Forms account and view submitted responses here.
                </p>
              </div>

              {authNotice && (
                <div className="max-w-md mx-auto p-3.5 rounded-xl bg-amber-950/40 border border-amber-700/50 text-xs text-amber-200 space-y-2.5 text-left">
                  <div className="flex items-start space-x-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-400" />
                    <span>{authNotice}</span>
                  </div>
                  {(isPopupBlocked || isEmbeddedIframe()) && typeof window !== 'undefined' && (
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 font-semibold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open App in New Tab</span>
                      </a>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-state"></div>
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              </div>

              {isEmbeddedIframe() && typeof window !== 'undefined' && (
                <p className="text-[11px] text-slate-400">
                  Pop-ups blocked in this preview?{' '}
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-300 hover:text-indigo-200 underline font-medium"
                  >
                    Open Slicer 3D in a new tab
                  </a>{' '}
                  to sign in without pop-ups.
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Connected User Bar */}
              <div className="flex items-center justify-between bg-slate-800/60 border border-slate-700/70 rounded-xl px-4 py-2.5">
                <div className="flex items-center space-x-2.5 overflow-hidden">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" />
                  <span className="text-xs text-slate-300 truncate">
                    Connected as <strong className="text-white">{user?.email || user?.displayName || 'Google User'}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex items-center space-x-1 text-xs text-slate-400 hover:text-rose-300 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-950/50 border border-red-700/60 text-xs text-red-200 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Sub-tab Switcher */}
              <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('deploy')}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center space-x-1.5 transition-all ${
                    activeSubTab === 'deploy' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Deploy Feedback Form</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubTab('responses');
                    if (deployedForm && !hasLoadedResponses) {
                      fetchResponses(deployedForm.formId);
                    }
                  }}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center space-x-1.5 transition-all ${
                    activeSubTab === 'responses' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Inbox className="w-3.5 h-3.5" />
                  <span>Collected Responses ({responses.length})</span>
                </button>
              </div>

              {activeSubTab === 'deploy' && (
                <div className="space-y-4">
                  {/* Active Deployed Form Card */}
                  {deployedForm && (
                    <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-700/50 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                            Live Google Form Deployed
                          </span>
                          <h3 className="text-sm font-bold text-white">{deployedForm.title}</h3>
                          <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                            Form ID: {deployedForm.formId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSubTab('responses');
                            fetchResponses(deployedForm.formId);
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors"
                        >
                          View Responses
                        </button>
                      </div>

                      <div className="flex items-center space-x-2">
                        <input
                          type="text"
                          readOnly
                          value={deployedForm.responderUri}
                          className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 font-mono focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleCopyResponderLink}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-medium text-white flex items-center space-x-1.5"
                        >
                          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                        </button>
                      </div>

                      <div className="flex items-center space-x-4 text-xs pt-1">
                        <a
                          href={deployedForm.responderUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center space-x-1 text-indigo-300 hover:text-indigo-200 font-medium underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Responder Form</span>
                        </a>
                        <a
                          href={deployedForm.editUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center space-x-1 text-slate-300 hover:text-white font-medium underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Edit in Google Forms</span>
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Create New Form Configuration */}
                  <div className="space-y-3 bg-slate-800/40 p-4 rounded-xl border border-slate-800">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Create &amp; Deploy New Feedback Form
                    </h3>

                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Form Title</label>
                      <input
                        type="text"
                        value={formTitle}
                        onChange={(e) => setFormTitle(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Form Description</label>
                      <textarea
                        rows={2}
                        value={formDescription}
                        onChange={(e) => setFormDescription(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 resize-none"
                      />
                    </div>

                    <label className="flex items-center space-x-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeCamQuestions}
                        onChange={(e) => setIncludeCamQuestions(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-indigo-500"
                      />
                      <span>Include Laser / CNC machine &amp; material question</span>
                    </label>

                    <div className="text-[11px] text-slate-400 bg-slate-950/60 p-3 rounded-lg border border-slate-800">
                      Includes: 1–5 Satisfaction Scale, Feature Usage Checkboxes, Machine/Material field, Bug/Fit Notes, and Feature Recommendations.
                    </div>

                    {/* Explicit User Confirmation Dialog before mutating Google Account */}
                    {showDeployConfirm ? (
                      <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/60 space-y-3">
                        <div className="flex items-start space-x-2.5">
                          <ShieldAlert className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                          <div className="text-xs text-amber-100 space-y-1">
                            <p className="font-bold">Create &amp; publish a new Google Form in your Google account?</p>
                            <p className="text-amber-200/80">
                              This will create &ldquo;{formTitle}&rdquo; with {includeCamQuestions ? 5 : 4} feedback questions and generate a shareable response link.
                            </p>
                          </div>
                        </div>
                        <div className="flex justify-end space-x-2">
                          <button
                            type="button"
                            onClick={() => setShowDeployConfirm(false)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-800"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmDeployForm}
                            className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500"
                          >
                            Confirm &amp; Deploy Form
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isDeploying || !formTitle.trim()}
                        onClick={() => setShowDeployConfirm(true)}
                        className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-colors"
                      >
                        {isDeploying ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Deploying Google Form...</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-4 h-4" />
                            <span>Deploy Google Form</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Attach existing Form ID */}
                  <form onSubmit={handleLoadExistingForm} className="flex items-center space-x-2 pt-1">
                    <input
                      type="text"
                      value={manualFormId}
                      onChange={(e) => setManualFormId(e.target.value)}
                      placeholder="Or load an existing Google Form ID..."
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="submit"
                      disabled={isDeploying || !manualFormId.trim()}
                      className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 rounded-lg border border-slate-700"
                    >
                      Load Form
                    </button>
                  </form>
                </div>
              )}

              {activeSubTab === 'responses' && (
                <div className="space-y-4">
                  {!deployedForm ? (
                    <div className="py-10 text-center text-xs text-slate-400 bg-slate-950/50 rounded-xl border border-slate-800">
                      Deploy a Google Form or load an existing Form ID first to inspect feedback responses.
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-bold text-white">{deployedForm.title}</h3>
                          <p className="text-[11px] text-slate-400">
                            {responses.length} {responses.length === 1 ? 'submission' : 'submissions'} collected
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => fetchResponses(deployedForm.formId)}
                          disabled={isLoadingResponses}
                          className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-medium text-white disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingResponses ? 'animate-spin' : ''}`} />
                          <span>Refresh</span>
                        </button>
                      </div>

                      {isLoadingResponses ? (
                        <div className="space-y-3">
                          {[1, 2].map((skeleton) => (
                            <div
                              key={skeleton}
                              className="p-4 rounded-xl bg-slate-800/50 border border-slate-800 animate-pulse space-y-2"
                            >
                              <div className="h-3 bg-slate-700 rounded w-1/3" />
                              <div className="h-3 bg-slate-700/70 rounded w-3/4" />
                              <div className="h-3 bg-slate-700/50 rounded w-1/2" />
                            </div>
                          ))}
                        </div>
                      ) : responses.length === 0 ? (
                        <div className="py-10 px-4 text-center bg-slate-950/50 rounded-xl border border-slate-800 space-y-2">
                          <Inbox className="w-7 h-7 text-slate-500 mx-auto" />
                          <p className="text-sm font-semibold text-slate-200">No feedback responses yet</p>
                          <p className="text-xs text-slate-400 max-w-sm mx-auto">
                            Share your responder link with testers and click Refresh once they submit feedback.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                          {responses.map((resp, idx) => (
                            <div
                              key={resp.responseId || idx}
                              className="p-4 rounded-xl bg-slate-800/50 border border-slate-700/70 space-y-2.5"
                            >
                              <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-700/60 pb-1.5">
                                <span className="font-semibold text-indigo-300">Response #{idx + 1}</span>
                                <span>
                                  {resp.submittedAt ? new Date(resp.submittedAt).toLocaleString() : 'Submitted'}
                                </span>
                              </div>
                              <div className="space-y-2">
                                {resp.answers.map((ans, aIdx) => (
                                  <div key={aIdx} className="text-xs">
                                    <p className="text-slate-400 font-medium">{ans.question}</p>
                                    <p className="text-slate-100 mt-0.5">
                                      {ans.values.length > 0 ? ans.values.join(', ') : '—'}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

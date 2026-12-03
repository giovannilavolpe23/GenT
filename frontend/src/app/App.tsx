import { useCallback, useEffect, useState } from "react";
import { LoginForm, RegisterForm } from "../features/auth/AuthForms";
import {
  getCurrentUser,
  HttpError,
  login as loginRequest,
  register as registerRequest,
  type AuthenticatedUser,
  type SessionUser,
  userFacingMessage
} from "../services/authApi";
import AdminDashboard from "../features/admin/AdminDashboard";
import StudentDashboard from "../features/student/StudentDashboard";
import Toast, { type ToastMessage } from "../components/Toast";
import schoolCrest from "../assets/et28escudo.png";

const TOKEN_KEY = "et28.accessToken";

type AuthMode = "login" | "register";
type AuthState =
  | { status: "checking" }
  | { status: "anonymous"; notice?: string }
  | { status: "authenticated"; user: SessionUser; email: string | null; token: string }
  | { status: "unavailable"; message: string };

function isUnauthorized(error: unknown): boolean {
  return error instanceof HttpError && error.status === 401;
}

export default function App() {
  const [mode, setMode] = useState<AuthMode>("login");
  const [authState, setAuthState] = useState<AuthState>({ status: "checking" });
  const [busy, setBusy] = useState(false);
  const [initialEmail, setInitialEmail] = useState("");
  const [profileOpenSignal, setProfileOpenSignal] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);


  const restoreSession = useCallback(async () => {
    let token: string | null;
    try {
      token = window.sessionStorage.getItem(TOKEN_KEY);
    } catch {
      setAuthState({
        status: "unavailable",
        message: "No pudimos recuperar tu sesión en este navegador. Iniciá sesión nuevamente."
      });
      return;
    }

    if (!token) {
      setAuthState({ status: "anonymous" });
      return;
    }

    setAuthState({ status: "checking" });
    try {
      const user = await getCurrentUser(token);
      setAuthState({ status: "authenticated", user, email: null, token });
    } catch (error) {
      if (isUnauthorized(error)) {
        window.sessionStorage.removeItem(TOKEN_KEY);
        setAuthState({
          status: "anonymous",
          notice: "Tu sesión venció o ya no es válida. Iniciá sesión nuevamente."
        });
        return;
      }
      setAuthState({ status: "unavailable", message: userFacingMessage(error) });
    }
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  async function handleLogin(email: string, password: string) {
    setBusy(true);
    try {
      const result = await loginRequest(email, password);
      window.sessionStorage.setItem(TOKEN_KEY, result.accessToken);
      setAuthState({
        status: "authenticated",
        user: { id: result.user.id, role: result.user.role },
        email: result.user.email,
        token: result.accessToken
      });
      setToast({ id: Date.now(), kind: "success", message: "Sesión iniciada." });
    } catch (error) {
      setToast({ id: Date.now(), kind: "error", message: userFacingMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(email: string, password: string) {
    setBusy(true);
    try {
      const user: AuthenticatedUser = await registerRequest(email, password);
      setInitialEmail(user.email);
      setMode("login");
      setToast({
        id: Date.now(),
        kind: "success",
        message: "Cuenta creada. Iniciá sesión para continuar."
      });
    } catch (error) {
      setToast({ id: Date.now(), kind: "error", message: userFacingMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  function handleLogout() {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY);
      setAuthState({ status: "anonymous", notice: "Se cerró la sesión." });
      setMode("login");
    } catch {
      setToast({
        id: Date.now(),
        kind: "error",
        message: "No se pudo cerrar la sesión. Intentá nuevamente."
      });
    }
  }

  function handleUnauthorized() {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY);
      setAuthState({
        status: "anonymous",
        notice: "Tu sesión venció o ya no es válida. Iniciá sesión nuevamente."
      });
      setMode("login");
    } catch {
      setAuthState({
        status: "unavailable",
        message: "Tu sesión ya no es válida. Actualizá la página e iniciá sesión nuevamente."
      });
    }
  }

  return (
    <main className="page-shell">
      <div className={authState.status === "authenticated" ? "workspace-shell" : "auth-shell"}>
        <header className="site-header">
          <div className="brand">
            <img
              className="brand-crest"
              src={schoolCrest}
              alt="Escudo de la Escuela Técnica N.º 28 República Francesa"
            />
            <div className="brand-copy">
              <strong>ET28</strong>
              <span>Gestión de notebooks</span>
            </div>
          </div>
          {authState.status === "authenticated" && (
            <div className="header-actions">
              {authState.user.role === "STUDENT" && (
                <button type="button" className="profile-button" onClick={() => setProfileOpenSignal((value) => value + 1)}>
                  <span className="avatar" aria-hidden="true">E</span>
                  <span>Perfil</span>
                </button>
              )}
              {authState.user.role === "ADMIN" && <span className="header-role">Administración</span>}
              <button type="button" className="button-secondary logout-button" onClick={handleLogout}>Cerrar sesión</button>
            </div>
          )}
        </header>

        {authState.status === "checking" && (
          <p role="status" aria-live="polite">
            Verificando la sesión…
          </p>
        )}

        {authState.status === "unavailable" && (
          <section aria-labelledby="session-error-title">
            <h1 id="session-error-title">No se pudo validar la sesión</h1>
            <p className="message message-error" role="alert">
              {authState.message}
            </p>
            <div className="button-row">
              <button type="button" onClick={() => void restoreSession()}>
                Reintentar
              </button>
              <button type="button" className="button-secondary" onClick={handleLogout}>
                Cerrar sesión
              </button>
            </div>
          </section>
        )}

        {authState.status === "anonymous" && (
          <>
            {authState.notice && (
              <p className="message message-info" role="status" aria-live="polite">
                {authState.notice}
              </p>
            )}
            {mode === "login" ? (
              <LoginForm
                busy={busy}
                initialEmail={initialEmail}
                onSubmit={handleLogin}
                onChangeMode={(nextMode) => {
                  setMode(nextMode);
                }}
              />
            ) : (
              <RegisterForm
                busy={busy}
                onSubmit={handleRegister}
                onChangeMode={(nextMode) => {
                  setMode(nextMode);
                }}
              />
            )}
          </>
        )}

        {authState.status === "authenticated" && (
          <>
            {authState.user.role === "ADMIN" ? (
              <AdminDashboard token={authState.token} onUnauthorized={handleUnauthorized} />
            ) : (
              <StudentDashboard
                token={authState.token}
                onUnauthorized={handleUnauthorized}
                openProfileSignal={profileOpenSignal}
              />
            )}
          </>
        )}
      </div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </main>
  );
}

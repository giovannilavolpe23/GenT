import { useCallback, useEffect, useState } from "react";
import { LoginForm, RegisterForm } from "../features/auth/AuthForms";
import {
  getCurrentUser,
  HttpError,
  login as loginRequest,
  register as registerRequest,
  type AuthenticatedUser,
  type SessionUser
} from "../services/authApi";

const TOKEN_KEY = "et28.accessToken";

type AuthMode = "login" | "register";
type AuthState =
  | { status: "checking" }
  | { status: "anonymous"; notice?: string }
  | { status: "authenticated"; user: SessionUser; email: string | null }
  | { status: "unavailable"; message: string };

function roleLabel(role: SessionUser["role"]): string {
  return role === "ADMIN" ? "Administrador" : "Estudiante";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof HttpError && error.status === 401;
}

export default function App() {
  const [mode, setMode] = useState<AuthMode>("login");
  const [authState, setAuthState] = useState<AuthState>({ status: "checking" });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [requestError, setRequestError] = useState("");
  const [initialEmail, setInitialEmail] = useState("");

  const restoreSession = useCallback(async () => {
    let token: string | null;
    try {
      token = window.sessionStorage.getItem(TOKEN_KEY);
    } catch {
      setAuthState({
        status: "unavailable",
        message: "El navegador no permitió acceder al almacenamiento de sesión."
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
      setAuthState({ status: "authenticated", user, email: null });
    } catch (error) {
      if (isUnauthorized(error)) {
        window.sessionStorage.removeItem(TOKEN_KEY);
        setAuthState({
          status: "anonymous",
          notice: "Tu sesión venció o ya no es válida. Iniciá sesión nuevamente."
        });
        return;
      }
      setAuthState({ status: "unavailable", message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  async function handleLogin(email: string, password: string) {
    setBusy(true);
    setRequestError("");
    setFeedback("");
    try {
      const result = await loginRequest(email, password);
      window.sessionStorage.setItem(TOKEN_KEY, result.accessToken);
      setAuthState({
        status: "authenticated",
        user: { id: result.user.id, role: result.user.role },
        email: result.user.email
      });
    } catch (error) {
      setRequestError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(email: string, password: string) {
    setBusy(true);
    setRequestError("");
    setFeedback("");
    try {
      const user: AuthenticatedUser = await registerRequest(email, password);
      setInitialEmail(user.email);
      setMode("login");
      setFeedback(
        `Cuenta de estudiante creada para ${user.email}. Iniciá sesión para continuar.`
      );
    } catch (error) {
      setRequestError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function handleLogout() {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY);
      setAuthState({ status: "anonymous", notice: "Se cerró la sesión." });
      setMode("login");
      setFeedback("");
      setRequestError("");
    } catch {
      setRequestError("No se pudo limpiar la sesión del navegador.");
    }
  }

  return (
    <main className="page-shell">
      <div className="auth-card">
        <header className="site-header">
          <p className="eyebrow">ET28 · Gestión de notebooks</p>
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
            {feedback && (
              <p className="message message-success" role="status" aria-live="polite">
                {feedback}
              </p>
            )}
            {requestError && (
              <p className="message message-error" role="alert">
                {requestError}
              </p>
            )}
            {mode === "login" ? (
              <LoginForm
                busy={busy}
                initialEmail={initialEmail}
                onSubmit={handleLogin}
                onChangeMode={(nextMode) => {
                  setMode(nextMode);
                  setFeedback("");
                  setRequestError("");
                }}
              />
            ) : (
              <RegisterForm
                busy={busy}
                onSubmit={handleRegister}
                onChangeMode={(nextMode) => {
                  setMode(nextMode);
                  setFeedback("");
                  setRequestError("");
                }}
              />
            )}
          </>
        )}

        {authState.status === "authenticated" && (
          <section aria-labelledby="session-title">
            <h1 id="session-title">Sesión iniciada</h1>
            <dl className="user-details">
              <div>
                <dt>Email</dt>
                <dd>
                  {authState.email ??
                    "No disponible: GET /api/auth/me no incluye el email."}
                </dd>
              </div>
              <div>
                <dt>Rol</dt>
                <dd>{roleLabel(authState.user.role)}</dd>
              </div>
            </dl>
            <button type="button" onClick={handleLogout}>
              Cerrar sesión
            </button>
          </section>
        )}

        <footer className="site-footer">
          <p>Acceso para estudiantes y administradores.</p>
        </footer>
      </div>
    </main>
  );
}

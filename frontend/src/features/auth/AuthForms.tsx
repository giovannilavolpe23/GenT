import { useState, type FormEvent } from "react";

type FormMode = "login" | "register";

interface FormProps {
  busy: boolean;
  onSubmit: (email: string, password: string) => Promise<void>;
  onChangeMode: (mode: FormMode) => void;
  initialEmail?: string;
}

function validateEmail(email: string): string | null {
  const normalizedEmail = email.trim();
  if (!normalizedEmail || normalizedEmail.length > 254) {
    return "Ingresá un correo electrónico de hasta 254 caracteres.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return "Ingresá un correo electrónico con formato válido.";
  }
  return null;
}

export function LoginForm({
  busy,
  onSubmit,
  onChangeMode,
  initialEmail = ""
}: FormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [validationError, setValidationError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const emailError = validateEmail(email);
    if (emailError) {
      setValidationError(emailError);
      return;
    }
    if (!password) {
      setValidationError("Ingresá tu contraseña.");
      return;
    }
    setValidationError("");
    await onSubmit(email, password);
  }

  return (
    <section aria-labelledby="login-title">
      <h1 id="login-title">Iniciar sesión</h1>
      <p>Ingresá con tu correo electrónico y contraseña.</p>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="login-email">Correo electrónico</label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby="login-email-help"
        />
        <span id="login-email-help" className="field-help">
          Usamos el correo electrónico con el que registraste tu cuenta.
        </span>

        <label htmlFor="login-password">Contraseña</label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        {validationError && (
          <p className="message message-error" role="alert">
            {validationError}
          </p>
        )}

        <button type="submit" disabled={busy}>
          {busy ? "Ingresando…" : "Iniciar sesión"}
        </button>
      </form>
      <p className="form-switch">
        ¿Todavía no tenés cuenta?{" "}
        <button type="button" className="link-button" onClick={() => onChangeMode("register")}>
          Crear cuenta
        </button>
      </p>
    </section>
  );
}

export function RegisterForm({ busy, onSubmit, onChangeMode }: FormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [validationError, setValidationError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const emailError = validateEmail(email);
    if (emailError) {
      setValidationError(emailError);
      return;
    }
    if (Array.from(password).length < 12) {
      setValidationError("La contraseña debe tener al menos 12 caracteres.");
      return;
    }
    setValidationError("");
    await onSubmit(email, password);
  }

  return (
    <section aria-labelledby="register-title">
      <h1 id="register-title">Crear cuenta de estudiante</h1>
      <p>Creá tu cuenta para empezar a reservar notebooks en ET28.</p>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="register-email">Correo electrónico</label>
        <input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby="register-email-help"
        />
        <span id="register-email-help" className="field-help">
          Usaremos este correo electrónico para identificar tu cuenta.
        </span>

        <label htmlFor="register-password">Contraseña</label>
        <input
          id="register-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-describedby="register-password-help"
        />
        <span id="register-password-help" className="field-help">
          Usá al menos 12 caracteres. No se requieren mayúsculas, números ni símbolos.
        </span>

        {validationError && (
          <p className="message message-error" role="alert">
            {validationError}
          </p>
        )}

        <button type="submit" disabled={busy}>
          {busy ? "Creando cuenta…" : "Crear cuenta"}
        </button>
      </form>
      <p className="form-switch">
        ¿Ya tenés cuenta?{" "}
        <button type="button" className="link-button" onClick={() => onChangeMode("login")}>
          Iniciar sesión
        </button>
      </p>
    </section>
  );
}

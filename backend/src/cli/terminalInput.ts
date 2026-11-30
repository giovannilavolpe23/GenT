import { StringDecoder } from "node:string_decoder";

export type RawTerminalInput = NodeJS.ReadStream;

export async function readHiddenLine(
  input: RawTerminalInput,
  output: NodeJS.WriteStream,
  prompt: string
): Promise<string> {
  const previousRawMode = input.isRaw ?? false;

  return new Promise<string>((resolve, reject) => {
    let value = "";
    let settled = false;
    const decoder = new StringDecoder("utf8");

    const cleanup = (): void => {
      input.removeListener("data", onData);
      input.removeListener("error", onError);
      input.removeListener("end", onEnd);
      try {
        input.setRawMode(previousRawMode);
      } finally {
        try {
          input.pause();
        } finally {
          output.write("\n");
        }
      }
    };

    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      try {
        cleanup();
      } catch (cleanupError) {
        reject(cleanupError);
        return;
      }
      if (error) reject(error);
      else resolve(value);
    };

    const onError = (error: Error): void => finish(error);
    const onEnd = (): void => finish(new Error("La entrada interactiva finalizó."));
    const onData = (chunk: Buffer | string): void => {
      const text = typeof chunk === "string" ? chunk : decoder.write(chunk);
      for (const character of text) {
        if (character === "\u0003") {
          finish(new Error("Entrada cancelada."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u0008" || character === "\u007f") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        if (character !== "\u0004") value += character;
      }
    };

    try {
      input.setRawMode(true);
      input.on("data", onData);
      input.once("error", onError);
      input.once("end", onEnd);
      output.write(prompt);
      input.resume();
    } catch (error) {
      finish(error instanceof Error ? error : new Error("Falló la entrada interactiva."));
    }
  });
}

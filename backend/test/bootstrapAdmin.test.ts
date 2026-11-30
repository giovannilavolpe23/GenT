import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { readHiddenLine, type RawTerminalInput } from "../src/cli/terminalInput.js";

class FakeTerminalInput extends EventEmitter {
  isTTY = true;
  isRaw = false;
  paused = true;
  readonly rawModes: boolean[] = [];

  setRawMode(mode: boolean): this {
    this.isRaw = mode;
    this.rawModes.push(mode);
    return this;
  }

  resume(): this {
    this.paused = false;
    return this;
  }

  pause(): this {
    this.paused = true;
    return this;
  }
}

function asTerminalInput(input: FakeTerminalInput): RawTerminalInput {
  return input as unknown as RawTerminalInput;
}

describe("bootstrap del administrador", () => {
  it("lee la contraseña sin mostrarla y restaura el modo previo del terminal", async () => {
    const input = new FakeTerminalInput();
    const output: string[] = [];
    const password = readHiddenLine(
      asTerminalInput(input),
      { write: (chunk: string) => output.push(chunk) } as never,
      "Contraseña: "
    );

    input.emit("data", Buffer.from("secreto-seguro\r"));

    assert.equal(await password, "secreto-seguro");
    assert.deepEqual(input.rawModes, [true, false]);
    assert.equal(input.paused, true);
    assert.equal(output.join(""), "Contraseña: \n");
  });

  it("restaura el modo del terminal si falla la escritura del prompt", async () => {
    const input = new FakeTerminalInput();
    const output = {
      write: () => {
        throw new Error("falló la terminal");
      }
    } as never;

    await assert.rejects(
      readHiddenLine(asTerminalInput(input), output, "Contraseña: "),
      /falló la terminal/
    );
    assert.deepEqual(input.rawModes, [true, false]);
  });

  it("rechaza ejecuciones sin terminal interactiva", () => {
    const cliPath = fileURLToPath(new URL("../src/cli/bootstrapAdmin.js", import.meta.url));
    const result = spawnSync(process.execPath, [cliPath], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH ?? "",
        SystemRoot: process.env.SystemRoot ?? ""
      }
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /requiere una terminal interactiva/);
    assert.doesNotMatch(result.stderr, /BOOTSTRAP_ADMIN_(EMAIL|PASSWORD)/);
  });

  it("rechaza argumentos en lugar de aceptar credenciales por línea de comandos", () => {
    const cliPath = fileURLToPath(new URL("../src/cli/bootstrapAdmin.js", import.meta.url));
    const result = spawnSync(process.execPath, [cliPath, "argumento-no-permitido"], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH ?? "",
        SystemRoot: process.env.SystemRoot ?? ""
      }
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /no acepta argumentos/);
  });
});

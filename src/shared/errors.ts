export type ValidationCode =
  | 'unknown_section'
  | 'unknown_section_type'
  | 'invalid_anchor'
  | 'invalid_props'
  | 'duplicate_section';

/** Thrown by applyOps; `issues` are short lines suitable for feeding back to the model. */
export class ValidationError extends Error {
  readonly code: ValidationCode;
  readonly sectionId?: string;
  readonly issues: string[];

  constructor(code: ValidationCode, message: string, opts: { sectionId?: string; issues?: string[] } = {}) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
    this.sectionId = opts.sectionId;
    this.issues = opts.issues ?? [];
  }
}

/** Why a chat turn ended without a normal reply. Shared by the server and the web client. */
export type ChatErrorCode = 'busy' | 'auth' | 'failed' | 'conflict';

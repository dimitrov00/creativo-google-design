import {
  type OperationId,
  Result,
  StoredFields,
  Tag,
} from '@creativo/domains/foundation/primitives';
import type { OperationIdField } from '@creativo/domains/contracts/ports';
import { idOf, idsOf, operationIdOf } from './wire-read';

/**
 * TYPED WIRE DECODER COMBINATORS — zero-dependency, Law 7 smart-constructor
 * field decoders shared across `apps/functions/src/wire/*.wire.ts`.
 *
 * Every field decoder answers `T` on success (including `null` for a valid
 * optional/nullable field) and `undefined` when the raw value is rejected.
 * `decodeFields` evaluates the schema in declaration order and short-circuits
 * on the first `undefined` with `Result.err(onInvalid(fieldName))`.
 */

/** A single field decoder: `undefined` signals rejection; any other value (including `null`) is accepted. */
export type FieldDecoder<T> = (raw: unknown, source: unknown) => T | undefined;

/** The decoded struct produced by a schema of {@link FieldDecoder}s. */
export type DecodedFields<S extends Record<string, FieldDecoder<unknown>>> = {
  readonly [K in keyof S]: Exclude<ReturnType<S[K]>, undefined>;
};

/** A whole number through a primitive's smart constructor, or `null`. */
export function wholeOf<T>(
  raw: unknown,
  of: (value: number) => Result<T, unknown>,
): T | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null;
  const parsed = of(raw);
  return parsed.ok ? parsed.value : null;
}

/** Reads an id field from `source` through its smart constructor, or `null`. */
export function fieldId<T>(
  source: unknown,
  name: string,
  parse: (value: string) => Result<T, unknown>,
): T | null {
  return idOf(StoredFields.field(source, name), parse);
}

/** Reads a whole-number primitive field from `source` through its smart constructor, or `null`. */
export function fieldWhole<T>(
  source: unknown,
  name: string,
  of: (value: number) => Result<T, unknown>,
): T | null {
  return wholeOf(StoredFields.field(source, name), of);
}

/** Reads a dictionary tag field from `source`, or `null`. */
export function fieldTag<D extends Record<string, string>>(
  source: unknown,
  name: string,
  dict: D,
): D[keyof D] | null {
  const raw = StoredFields.field(source, name);
  return typeof raw === 'string' && Tag.has(dict, raw)
    ? (raw as D[keyof D])
    : null;
}

/** Required branded string / id field (`parse` smart constructor). */
export function reqId<T>(
  parse: (value: string) => Result<T, unknown>,
): FieldDecoder<T> {
  return (raw) => idOf(raw, parse) ?? undefined;
}

/** Optional / nullable branded string / id field: absent or `null` → `null`; invalid → rejected. */
export function optId<T>(
  parse: (value: string) => Result<T, unknown>,
): FieldDecoder<T | null> {
  return (raw) =>
    raw === undefined || raw === null ? null : (idOf(raw, parse) ?? undefined);
}

/** Required whole-number primitive field (`of` smart constructor). */
export function reqWhole<T>(
  of: (value: number) => Result<T, unknown>,
): FieldDecoder<T> {
  return (raw) => wholeOf(raw, of) ?? undefined;
}

/** Optional / nullable whole-number primitive field: absent or `null` → `null`; invalid → rejected. */
export function optWhole<T>(
  of: (value: number) => Result<T, unknown>,
): FieldDecoder<T | null> {
  return (raw) =>
    raw === undefined || raw === null ? null : (wholeOf(raw, of) ?? undefined);
}

/** Required dictionary tag field (`Tag.has`). */
export function reqTag<D extends Record<string, string>>(
  dict: D,
): FieldDecoder<D[keyof D]> {
  return (raw) =>
    typeof raw === 'string' && Tag.has(dict, raw)
      ? (raw as D[keyof D])
      : undefined;
}

/** Required bounded list of ids (`idsOf` — absent reads as `[]`). */
export function reqIds<T>(
  parse: (value: string) => Result<T, unknown>,
  max: number,
): FieldDecoder<readonly T[]> {
  return (raw) => idsOf(raw, parse, max) ?? undefined;
}

/** Required operation id read from the enclosing payload via {@link operationIdOf}. */
export function reqOpId(field: OperationIdField): FieldDecoder<OperationId> {
  return (_raw, source) => operationIdOf(source, field) ?? undefined;
}

/**
 * Decodes every field of `schema` from `source` in key order, returning the
 * first failing field's error via `onInvalid(field)`.
 */
export function decodeFields<
  S extends Record<string, FieldDecoder<unknown>>,
  E,
>(
  source: unknown,
  schema: S,
  onInvalid: (field: keyof S & string) => E,
): Result<DecodedFields<S>, E> {
  const entries: [string, unknown][] = [];
  for (const [key, decode] of Object.entries(schema)) {
    const value = decode(StoredFields.field(source, key), source);
    if (value === undefined) {
      return Result.err(onInvalid(key as keyof S & string));
    }
    entries.push([key, value]);
  }
  return Result.ok(Object.fromEntries(entries) as DecodedFields<S>);
}

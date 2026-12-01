/*!
 * The Standard Schema interface, version 1, copied from @standard-schema/spec 1.1.0
 * (https://standardschema.dev), under its licence:
 *
 * MIT License
 *
 * Copyright (c) 2024 Colin McDonnell
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
// Copied as the spec offers ("copy/paste the code block below into their codebase"), so a page's
// read takes a validator of any library that implements it (zod, Valibot, ArkType …) without a
// dependency of the package's own. Its namespaces are written out as plain interfaces of the same
// shape, `StandardSchemaV1.Issue` as `StandardSchemaIssue` and so on, since the package's lint
// refuses namespaces, and only the three a page's read names are exported: a type matches by its
// shape, so every validator that implements the spec fits. The licence above is a pinned comment
// (`/*!`), which the declaration in dist/ keeps, so every copy carries it
// (test/third-party-licenses.test.ts).

/** The Standard Schema interface. */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  /** The Standard Schema properties. */
  readonly "~standard": StandardSchemaProps<Input, Output>
}

/** The Standard Schema properties interface. */
interface StandardSchemaProps<Input = unknown, Output = Input> {
  /** The version number of the standard. */
  readonly version: 1
  /** The vendor name of the schema library. */
  readonly vendor: string
  /** Validates unknown input values. */
  readonly validate: (
    value: unknown,
    options?: StandardSchemaOptions,
  ) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>
  /** Inferred types associated with the schema. */
  readonly types?: StandardSchemaTypes<Input, Output> | undefined
}

/** The result interface of the validate function. */
type StandardSchemaResult<Output> = StandardSchemaSuccess<Output> | StandardSchemaFailure

/** The result interface if validation succeeds. */
interface StandardSchemaSuccess<Output> {
  /** The typed output value. */
  readonly value: Output
  /** A falsy value for `issues` indicates success. */
  readonly issues?: undefined
}

/** The options of the validate function. */
interface StandardSchemaOptions {
  /** Explicit support for additional vendor-specific parameters, if needed. */
  readonly libraryOptions?: Record<string, unknown> | undefined
}

/** The result interface if validation fails. */
interface StandardSchemaFailure {
  /** The issues of failed validation. */
  readonly issues: ReadonlyArray<StandardSchemaIssue>
}

/** The issue interface of the failure output. */
export interface StandardSchemaIssue {
  /** The error message of the issue. */
  readonly message: string
  /** The path of the issue, if any. */
  readonly path?: ReadonlyArray<PropertyKey | StandardSchemaPathSegment> | undefined
}

/** The path segment interface of the issue. */
export interface StandardSchemaPathSegment {
  /** The key representing a path segment. */
  readonly key: PropertyKey
}

/** The Standard Schema types interface. */
interface StandardSchemaTypes<Input = unknown, Output = Input> {
  /** The input type of the schema. */
  readonly input: Input
  /** The output type of the schema. */
  readonly output: Output
}

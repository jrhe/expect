import { Schema } from "effect";

export class AndroidDeviceSelectionError extends Schema.ErrorClass<AndroidDeviceSelectionError>(
  "@mobile/AndroidDeviceSelectionError",
)({
  _tag: Schema.tag("AndroidDeviceSelectionError"),
  cause: Schema.String,
}) {
  message = this.cause;
}

export class AndroidToolchainError extends Schema.ErrorClass<AndroidToolchainError>(
  "@mobile/AndroidToolchainError",
)({
  _tag: Schema.tag("AndroidToolchainError"),
  cause: Schema.String,
}) {
  message = this.cause;
}

export class AppiumServerError extends Schema.ErrorClass<AppiumServerError>(
  "@mobile/AppiumServerError",
)({
  _tag: Schema.tag("AppiumServerError"),
  cause: Schema.String,
}) {
  message = this.cause;
}

export class MobileSessionError extends Schema.ErrorClass<MobileSessionError>(
  "@mobile/MobileSessionError",
)({
  _tag: Schema.tag("MobileSessionError"),
  cause: Schema.String,
}) {
  message = this.cause;
}

export class MobileRefNotFoundError extends Schema.ErrorClass<MobileRefNotFoundError>(
  "@mobile/MobileRefNotFoundError",
)({
  _tag: Schema.tag("MobileRefNotFoundError"),
  ref: Schema.String,
}) {
  message = `No mobile snapshot ref found for ${this.ref}`;
}

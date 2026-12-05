/**
 * Security settings tab: two-factor authentication with an authenticator app,
 * and passkeys when the server offers them (`PasskeysCard`).
 *
 * Turning it on is two steps in one form: "start" creates the factor and
 * shows its QR code, "finish" checks the first code. Finishing upgrades the
 * session to `aal2`, so the member is not asked for a code again right away.
 * Turning it off needs that `aal2` session.
 *
 * @see {@link file://./../../modules/auth/two-factor.server.ts}
 */
import { useEffect, useState } from "react";
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
} from "react-router";
import { data, useActionData, useLoaderData } from "react-router";
import { z } from "zod";
import { Form } from "~/components/custom-form";
import { ShelfOTP } from "~/components/forms/otp-input";
import { Button } from "~/components/shared/button";
import { Card } from "~/components/shared/card";
import { PasskeysCard } from "~/components/user/passkeys-card";
import { useDisabled } from "~/hooks/use-disabled";
import { listPasskeys, passkeysEnabled } from "~/modules/auth/passkey.server";
import {
  disableTotp,
  finishTotpEnrollment,
  getTwoFactorStatus,
  startTotpEnrollment,
} from "~/modules/auth/two-factor.server";
import { appendToMetaTitle, brandName } from "~/utils/append-to-meta-title";
import { makeShelfError } from "~/utils/error";
import { assertIsPost, error, parseData, payload } from "~/utils/http.server";
import {
  PermissionAction,
  PermissionEntity,
} from "~/utils/permissions/permission.data";
import { requirePermission } from "~/utils/roles.server";

export async function loader({ context, request }: LoaderFunctionArgs) {
  const auth = context.getSession();
  try {
    await requirePermission({
      userId: auth.userId,
      request,
      entity: PermissionEntity.userData,
      action: PermissionAction.read,
    });
    const [status, passkeys] = await Promise.all([
      getTwoFactorStatus(auth.accessToken),
      passkeysEnabled() ? listPasskeys(auth.accessToken) : null,
    ]);
    return payload({ title: "Security", ...status, passkeys });
  } catch (cause) {
    const reason = makeShelfError(cause, { userId: auth.userId });
    throw data(error(reason), { status: reason.status });
  }
}

const ActionSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("start") }),
  z.object({
    intent: z.literal("finish"),
    factorId: z.string().min(1),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter the 6-digit code from your app."),
  }),
  z.object({ intent: z.literal("disable") }),
]);

export async function action({ context, request }: ActionFunctionArgs) {
  const auth = context.getSession();
  try {
    assertIsPost(request);
    await requirePermission({
      userId: auth.userId,
      request,
      entity: PermissionEntity.userData,
      action: PermissionAction.update,
    });
    const form = parseData(await request.formData(), ActionSchema, {
      shouldBeCaptured: false,
    });

    switch (form.intent) {
      case "start": {
        const enrollment = await startTotpEnrollment(auth, brandName());
        return payload({ step: "scan" as const, ...enrollment });
      }
      case "finish": {
        const upgraded = await finishTotpEnrollment(
          auth,
          form.factorId,
          form.otp
        );
        context.setSession(upgraded);
        return payload({ step: "done" as const });
      }
      case "disable": {
        await disableTotp(auth);
        return payload({ step: "disabled" as const });
      }
    }
  } catch (cause) {
    const reason = makeShelfError(cause, { userId: auth.userId });
    return data(error(reason), { status: reason.status });
  }
}

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? appendToMetaTitle(data.title) : "" },
];

export const handle = {
  breadcrumb: () => "Security",
};

/** The QR step, shown after "Turn on" until the first code is accepted. */
function ScanStep({
  factorId,
  qrCode,
  secret,
  errorMessage,
}: {
  factorId: string;
  qrCode: string;
  secret: string;
  errorMessage?: string;
}) {
  const disabled = useDisabled();
  return (
    <div className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
        <li>
          Open an authenticator app on your phone (Google Authenticator,
          Microsoft Authenticator, 1Password and similar).
        </li>
        <li>Scan this QR code, or type in the key below it.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {/* White behind the code on both themes, so phone cameras can read it. */}
      <img
        src={qrCode}
        alt="QR code for your authenticator app"
        className="size-44 rounded border border-gray-200 bg-[#ffffff] p-2"
      />
      <p className="text-sm text-gray-600">
        Key:{" "}
        <code className="select-all break-all rounded bg-gray-100 px-1 py-0.5 text-gray-900">
          {secret}
        </code>
      </p>
      <Form method="post" className="flex max-w-xs flex-col gap-3">
        <input type="hidden" name="intent" value="finish" />
        <input type="hidden" name="factorId" value={factorId} />
        <ShelfOTP error={errorMessage} />
        <Button type="submit" disabled={disabled}>
          Confirm and turn on
        </Button>
      </Form>
    </div>
  );
}

export default function SecuritySettings() {
  const { enabled, passkeys } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const disabled = useDisabled();

  const errorMessage = result?.error?.message;

  // The QR step stays open until a code is accepted: a wrong code returns an
  // error, and the factor it belongs to is still waiting to be confirmed.
  const [scan, setScan] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  useEffect(() => {
    if (!result || result.error) return;
    if (result.step === "scan" && "factorId" in result) {
      setScan({
        factorId: result.factorId,
        qrCode: result.qrCode,
        secret: result.secret,
      });
    } else {
      setScan(null);
    }
  }, [result]);

  return (
    <div className="flex flex-col gap-4">
      <Card className="my-0">
        <h3 className="text-text-lg font-semibold text-gray-900">
          Two-factor authentication
        </h3>
        <p className="mt-1 text-sm text-gray-600">
          After your password or email code, also ask for a code from an
          authenticator app on your phone.
        </p>

        <div className="mt-5">
          {scan ? (
            <ScanStep
              factorId={scan.factorId}
              qrCode={scan.qrCode}
              secret={scan.secret}
              errorMessage={errorMessage}
            />
          ) : enabled ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm font-medium text-success-700">
                On. You will be asked for a code each time you sign in.
              </p>
              <Form
                method="post"
                onSubmit={(event) => {
                  if (
                    !window.confirm(
                      "Turn off two-factor authentication? Signing in will only need your password or email code."
                    )
                  ) {
                    event.preventDefault();
                  }
                }}
              >
                <input type="hidden" name="intent" value="disable" />
                <Button type="submit" variant="secondary" disabled={disabled}>
                  Turn off
                </Button>
              </Form>
            </div>
          ) : (
            <Form method="post">
              <input type="hidden" name="intent" value="start" />
              <Button type="submit" disabled={disabled}>
                Turn on
              </Button>
            </Form>
          )}
          {errorMessage && !scan ? (
            <p className="mt-3 text-sm text-error-500" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </Card>
      {passkeys ? <PasskeysCard passkeys={passkeys} /> : null}
    </div>
  );
}

/**
 * Two-factor sign-in step.
 *
 * The `protect` middleware sends every member who has an authenticator app
 * here until their session is upgraded, whatever way they signed in. The code
 * is checked against Supabase Auth, and the upgraded (`aal2`) session replaces
 * the cookie's.
 *
 * @see {@link file://./../../modules/auth/two-factor.server.ts}
 */
import { useRef } from "react";
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
} from "react-router";
import { data, redirect, useActionData } from "react-router";
import { z } from "zod";
import { Form } from "~/components/custom-form";
import { ShelfOTP } from "~/components/forms/otp-input";
import { Button } from "~/components/shared/button";
import { useSearchParams } from "~/hooks/search-params";
import { useDisabled } from "~/hooks/use-disabled";
import {
  needsSecondFactor,
  verifySignInCode,
} from "~/modules/auth/two-factor.server";
import { appendToMetaTitle } from "~/utils/append-to-meta-title";
import { makeShelfError } from "~/utils/error";
import {
  assertIsPost,
  error,
  parseData,
  payload,
  safeRedirect,
} from "~/utils/http.server";

export async function loader({ context, request }: LoaderFunctionArgs) {
  const auth = context.getSession();
  const redirectTo = new URL(request.url).searchParams.get("redirectTo");

  if (!(await needsSecondFactor(auth).catch(() => true))) {
    return redirect(safeRedirect(redirectTo, "/"));
  }

  return payload({
    title: "Two-factor authentication",
    subHeading: "Enter the 6-digit code from your authenticator app.",
  });
}

export async function action({ context, request }: ActionFunctionArgs) {
  const auth = context.getSession();
  try {
    assertIsPost(request);
    const { otp, redirectTo } = parseData(
      await request.formData(),
      z.object({
        otp: z
          .string()
          .trim()
          .regex(/^\d{6}$/, "Enter the 6-digit code from your app."),
        redirectTo: z.string().optional(),
      }),
      { shouldBeCaptured: false }
    );

    const upgraded = await verifySignInCode(auth, otp);
    context.setSession(upgraded);

    return redirect(safeRedirect(redirectTo, "/"));
  } catch (cause) {
    const reason = makeShelfError(cause, { userId: auth.userId });
    return data(error(reason), { status: reason.status });
  }
}

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? appendToMetaTitle(data.title) : "" },
];

export default function TwoFactorPage() {
  const result = useActionData<typeof action>();
  const [searchParams] = useSearchParams();
  const disabled = useDisabled();
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <div className="flex flex-col gap-6">
      <Form ref={formRef} method="post" className="space-y-6">
        <ShelfOTP
          error={result?.error?.message}
          onComplete={() => formRef.current?.requestSubmit()}
        />
        <input
          type="hidden"
          name="redirectTo"
          value={searchParams.get("redirectTo") ?? ""}
        />
        <Button type="submit" className="w-full" disabled={disabled}>
          Verify
        </Button>
      </Form>

      <p className="text-center text-sm text-gray-600">
        Lost your phone? Ask your administrator to reset two-factor
        authentication for your account.
      </p>

      <Form method="post" action="/logout" className="text-center">
        <Button type="submit" variant="link">
          Log out
        </Button>
      </Form>
    </div>
  );
}

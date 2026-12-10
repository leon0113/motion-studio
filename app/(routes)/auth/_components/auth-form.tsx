"use client";

import { Loader2Icon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { signInAction, type SignInState } from "../actions";

/** The admin sign-in form. The "email" field takes the admin login (e.g. "admin"), so it isn't type="email". */
export function AuthForm() {
  const next = useSearchParams().get("next") ?? "";
  const [state, formAction, pending] = useActionState<SignInState, FormData>(signInAction, {});

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="next" value={next} />
      <FieldGroup>
        <Field data-invalid={!!state.error}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            name="email"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="admin"
            defaultValue={state.email}
            required
            className="h-11"
            aria-invalid={!!state.error}
          />
        </Field>
        <Field data-invalid={!!state.error}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            required
            className="h-11"
            aria-invalid={!!state.error}
          />
          <FieldError>{state.error}</FieldError>
        </Field>
      </FieldGroup>

      <Button type="submit" size="lg" disabled={pending} className="h-11 text-[15px]">
        {pending && <Loader2Icon className="animate-spin" aria-hidden />}
        Sign in
      </Button>
    </form>
  );
}

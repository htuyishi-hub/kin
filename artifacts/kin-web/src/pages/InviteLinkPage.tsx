import React, { useEffect, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { Loader2, Gift, ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api";

type InviteStatus = {
  valid?: boolean;
  inviterName?: string;
  message?: string;
};

export default function InviteLinkPage() {
  const [, params] = useRoute("/invite/:code");
  const [, setLocation] = useLocation();
  const code = (params?.code ?? "").trim().toUpperCase();
  const [status, setStatus] = useState<"loading" | "valid" | "invalid">("loading");
  const [invite, setInvite] = useState<InviteStatus>({});

  useEffect(() => {
    let active = true;
    if (!code) {
      setStatus("invalid");
      return;
    }
    apiFetch(`/api/invites/validate/${encodeURIComponent(code)}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data?.valid) throw new Error(data?.message || "This invitation is no longer available.");
        if (active) {
          setInvite(data);
          setStatus("valid");
        }
      })
      .catch((error) => {
        if (active) {
          setInvite({ message: error?.message || "This invitation is no longer available." });
          setStatus("invalid");
        }
      });
    return () => { active = false; };
  }, [code]);

  return (
    <main className="min-h-[70vh] flex items-center justify-center px-6 py-12 bg-[#0D1117] text-[#F0EDE6]">
      <section className="w-full max-w-md rounded-3xl border border-[#30363D] bg-[#161B22] p-8 text-center shadow-xl">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#C9A84C]/15 text-[#C9A84C]">
          <Gift size={26} />
        </div>
        {status === "loading" ? (
          <>
            <Loader2 className="mx-auto mb-4 h-6 w-6 animate-spin text-[#C9A84C]" />
            <h1 className="font-serif text-2xl font-bold">Checking your invitation</h1>
            <p className="mt-2 text-sm text-[#A8A49E]">Please wait while we verify this KINN invite.</p>
          </>
        ) : status === "valid" ? (
          <>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C9A84C]">You are invited</p>
            <h1 className="mt-3 font-serif text-3xl font-bold">Join KINN</h1>
            <p className="mt-3 text-sm leading-6 text-[#C7C4BD]">
              {invite.inviterName ? `${invite.inviterName} invited you to join KINN.` : "Someone invited you to join KINN."}
              {" "}Create an account to meet people through a more trusted introduction network.
            </p>
            <button
              onClick={() => setLocation(`/signup?invite=${encodeURIComponent(code)}`)}
              className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C9A84C] px-5 py-3.5 font-bold text-[#0D1117] transition hover:opacity-90"
            >
              Continue <ArrowRight size={18} />
            </button>
          </>
        ) : (
          <>
            <h1 className="font-serif text-2xl font-bold">Invitation unavailable</h1>
            <p className="mt-3 text-sm leading-6 text-[#A8A49E]">{invite.message || "This invitation is invalid or has expired."}</p>
            <button
              onClick={() => setLocation("/")}
              className="mt-7 w-full rounded-full border border-[#484F58] px-5 py-3.5 font-semibold text-[#F0EDE6]"
            >
              Visit KINN
            </button>
          </>
        )}
      </section>
    </main>
  );
}

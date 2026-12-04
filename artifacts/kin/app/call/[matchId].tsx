import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Linking, Platform, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/contexts/AuthContext";
import { Colors } from "@/constants/colors";
import { LiveKitCallRoom } from "@/components/LiveKitCallRoom";

type CallInfo = {
  callId: string;
  serverUrl: string;
  token: string;
  callType: "audio" | "video";
  durationLimitSeconds: number;
  remainingSeconds?: number;
};

const apiBaseUrl = process.env.EXPO_PUBLIC_API_URL ?? process.env.VITE_API_URL ?? (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "https://kin-x81d.onrender.com");

function clock(seconds: number) {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60).toString().padStart(2, "0")}:${(safe % 60).toString().padStart(2, "0")}`;
}

export default function MatchCallScreen() {
  const { matchId: rawMatchId, callType: rawCallType } = useLocalSearchParams<{ matchId: string; callType?: string }>();
  const matchId = String(rawMatchId ?? "");
  const callType: "audio" | "video" = rawCallType === "audio" ? "audio" : "video";
  const { token } = useAuth();
  const [call, setCall] = useState<CallInfo | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(120);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [paymentPending, setPaymentPending] = useState(false);
  const [error, setError] = useState("");
  const [ended, setEnded] = useState(false);

  const startCall = useCallback(async () => {
    if (!token || !matchId) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/calls/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ matchId, callType }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 402) setEnded(true);
        if (data.code === "LIVEKIT_KEYS_REQUIRED") setError("LiveKit is not configured yet. Add the server URL, API key and API secret to enable calls.");
        else if (data.code === "CALL_TIME_REQUIRED") setError("Your free video time has been used. Purchase more call time to continue.");
        else if (data.code === "CALL_TIME_EXPIRED") setEnded(true);
        else if (!data.code) setError(data.message || "Could not start this call.");
        return;
      }
      setCall(data);
      setRemainingSeconds(Number(data.remainingSeconds ?? data.durationLimitSeconds) || 0);
      setEnded(false);
      setPaymentPending(false);
    } catch {
      setError("Could not connect to KINN calls. Check your internet connection.");
    } finally {
      setLoading(false);
    }
  }, [callType, matchId, token]);

  useEffect(() => { void startCall(); }, [startCall]);

  const refreshCallStatus = useCallback(async () => {
    if (!token || !call) return;
    try {
      const response = await fetch(`${apiBaseUrl}/api/calls/${call.callId}/status`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) return;
      const data = await response.json();
      setRemainingSeconds(Number(data.remainingSeconds) || 0);
      if (data.status === "ended" || Number(data.remainingSeconds) <= 0) {
        setCall(null);
        setEnded(true);
      }
    } catch {}
  }, [call, token]);

  useEffect(() => {
    if (!call) return;
    const poll = setInterval(() => void refreshCallStatus(), 5000);
    return () => clearInterval(poll);
  }, [call, refreshCallStatus]);

  useEffect(() => {
    if (!call) return;
    const countdown = setInterval(() => setRemainingSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(countdown);
  }, [call]);

  useEffect(() => {
    if (remainingSeconds > 0 || !call) return;
    void refreshCallStatus();
  }, [remainingSeconds, call, refreshCallStatus]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshCallStatus();
    });
    return () => subscription.remove();
  }, [refreshCallStatus]);

  const endCall = async () => {
    if (!token || !call || busy) return;
    setBusy(true);
    try {
      await fetch(`${apiBaseUrl}/api/calls/${call.callId}/end`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    } finally {
      setCall(null);
      setEnded(true);
      setBusy(false);
    }
  };

  const buyMoreTime = async () => {
    if (!token || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/payments/initiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ productType: "call_extension", matchId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.code === "CALL_EXTENSION_PRICE_REQUIRED") setError("Call extension pricing will be configured with the MoMo payment setup.");
        else setError(data.message || "Could not start payment.");
        return;
      }
      setPaymentPending(true);
      if (data.ussdDialerUrl) await Linking.openURL(data.ussdDialerUrl);
    } catch {
      setError("Could not open the payment request.");
    } finally {
      setBusy(false);
    }
  };

  const checkPaymentAndContinue = async () => {
    if (!token || busy) return;
    setBusy(true);
    setError("");
    try {
      const paymentsResponse = await fetch(`${apiBaseUrl}/api/payments`, { headers: { Authorization: `Bearer ${token}` } });
      const payments = paymentsResponse.ok ? await paymentsResponse.json() : [];
      const paid = Array.isArray(payments) && payments.some((payment: any) =>
        payment.productType === "call_extension" &&
        payment.status === "completed" &&
        payment.metadata?.matchId === matchId
      );
      if (!paid) {
        setError("Payment is not confirmed yet. Please wait a moment and check again.");
        return;
      }
      if (call) {
        const response = await fetch(`${apiBaseUrl}/api/calls/${call.callId}/extend`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Could not extend this call.");
        setRemainingSeconds(Number(data.durationLimitSeconds) - Math.floor((Date.now() - Date.now()) / 1000));
      } else {
        await startCall();
      }
      setPaymentPending(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not activate call time.");
    } finally {
      setBusy(false);
    }
  };

  const onContinuePaid = async () => {
    if (!token || busy) return;
    setBusy(true);
    setError("");
    try {
      if (call) {
        const response = await fetch(`${apiBaseUrl}/api/calls/${call.callId}/extend`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.code === "CALL_TIME_REQUIRED" ? "Call time has not been credited yet. Complete your payment first." : "Could not extend this call.");
        setRemainingSeconds(Number(data.durationLimitSeconds) - Math.floor((Date.now() - Date.now()) / 1000));
        setCall((current) => current ? { ...current, durationLimitSeconds: Number(data.durationLimitSeconds) } : current);
      } else {
        await startCall();
      }
      setEnded(false);
      setPaymentPending(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not continue the call.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#080D12", paddingTop: Platform.OS === "web" ? 12 : 44, paddingHorizontal: 16, paddingBottom: 24, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 8 }}><Feather name="arrow-left" size={22} color={Colors.bone} /></TouchableOpacity>
        <View style={{ alignItems: "center", gap: 3 }}>
          <Text style={{ color: Colors.bone, fontFamily: "Fraunces_700Bold", fontSize: 20 }}>{callType === "video" ? "Video date" : "Voice date"}</Text>
          <Text style={{ color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 11 }}>Private call with your KINN match</Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      {call ? (
        <>
          <View style={{ flex: 1, minHeight: 240 }}>
            <LiveKitCallRoom serverUrl={call.serverUrl} token={call.token} callType={call.callType} />
          </View>
          <View style={{ alignItems: "center", gap: 5 }}>
            <Text style={{ color: Colors.boneDim, fontSize: 11, fontFamily: "Inter_600SemiBold" }}>{call.paidSecondsGranted > 0 ? "PAID CALL TIME" : "FREE VIDEO TIME"}</Text>
            <Text style={{ color: remainingSeconds <= 15 ? Colors.danger : Colors.trust, fontFamily: "Fraunces_700Bold", fontSize: 36, fontVariant: ["tabular-nums"] }}>{clock(remainingSeconds)}</Text>
            <Text style={{ color: Colors.boneDim, fontSize: 11, textAlign: "center" }}>Your free video allowance is two minutes per match. You can purchase more time to continue.</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 14 }}>
            <TouchableOpacity onPress={buyMoreTime} disabled={busy} style={{ backgroundColor: Colors.inkRaised, borderWidth: 1, borderColor: Colors.gold, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 13 }}>
              <Text style={{ color: Colors.gold, fontFamily: "Inter_700Bold", fontSize: 12 }}>Add call time</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={endCall} disabled={busy} style={{ backgroundColor: Colors.danger, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 13, flexDirection: "row", alignItems: "center", gap: 7 }}>
              <Feather name="phone-off" size={15} color="#FFFFFF" />
              <Text style={{ color: "#FFFFFF", fontFamily: "Inter_700Bold", fontSize: 12 }}>End call</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 20, gap: 16 }}>
          <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: Colors.inkRaised, borderWidth: 1, borderColor: Colors.trustDim, alignItems: "center", justifyContent: "center" }}>
            <Feather name={callType === "video" ? "video" : "phone"} size={30} color={Colors.trust} />
          </View>
          {loading ? <ActivityIndicator color={Colors.trust} size="large" /> : (
            <>
              <Text style={{ color: Colors.bone, fontFamily: "Fraunces_700Bold", fontSize: 22, textAlign: "center" }}>{ended ? "Your free call time has ended" : "Ready to connect?"}</Text>
              <Text style={{ color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 13, textAlign: "center", lineHeight: 20 }}>Start with two free minutes of video. If you both want to keep talking, add paid call time securely through KINN.</Text>
              <TouchableOpacity onPress={startCall} disabled={busy} style={{ backgroundColor: Colors.trust, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 14 }}>
                <Text style={{ color: Colors.night, fontFamily: "Inter_700Bold", fontSize: 13 }}>Start call</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={buyMoreTime} disabled={busy} style={{ borderWidth: 1, borderColor: Colors.gold, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 }}>
                <Text style={{ color: Colors.gold, fontFamily: "Inter_700Bold", fontSize: 12 }}>Buy more call time</Text>
              </TouchableOpacity>
              {paymentPending && <TouchableOpacity onPress={checkPaymentAndContinue} disabled={busy} style={{ padding: 8 }}><Text style={{ color: Colors.trust, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>I've paid — check payment</Text></TouchableOpacity>}
            </>
          )}
        </View>
      )}
      {!!error && <Text style={{ color: Colors.danger, textAlign: "center", fontSize: 11 }}>{error}</Text>}
      <Text style={{ color: "#66717C", fontSize: 10, textAlign: "center" }}>Calls are private between matched members. Please be respectful and report unsafe behaviour.</Text>
    </View>
  );
}

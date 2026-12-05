import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";

const API = process.env.EXPO_PUBLIC_API_URL ?? process.env.VITE_API_URL ?? (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "https://kin-x81d.onrender.com");

type Group = { id: string; name: string; groupType: "pair" | "hangout"; city: string; activity?: string | null; activityAt?: string | null; memberCount: number; myRole?: string };
type Candidate = { id: string; name: string; groupType: "pair" | "hangout"; city: string; activity?: string | null; activityAt?: string | null; description?: string; memberCount: number; members: { id: string; name: string }[] };
type Match = { id: string; groupA: string; groupB: string; createdAt: string };
type Message = { id: string; senderId: string; text: string; createdAt: string };
type GroupPerson = { id: string; name: string; role?: string };
type DirectChatRequest = { id: string; status: string; direction: "incoming" | "outgoing"; otherUserId: string; otherUserName: string; matchId?: string | null };

export default function GroupDatingScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { token, userId } = useAuth();
  const params = useLocalSearchParams<{ matchId?: string }>();
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupPerson[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [activeGroup, setActiveGroup] = useState("");
  const [activeMatch, setActiveMatch] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [matchPeople, setMatchPeople] = useState<GroupPerson[]>([]);
  const [directChatRequests, setDirectChatRequests] = useState<DirectChatRequest[]>([]);
  const [message, setMessage] = useState("");
  const [groupType, setGroupType] = useState<"pair" | "hangout">("pair");
  const [groupName, setGroupName] = useState("");
  const [city, setCity] = useState("");
  const [activity, setActivity] = useState("");
  const [activityAt, setActivityAt] = useState("");
  const [activityLocation, setActivityLocation] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [createdInvite, setCreatedInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!token) throw new Error("Please sign in again.");
    const response = await fetch(`${API}/api${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message ?? data.code ?? "Something went wrong. Please try again.");
    return data;
  }, [token]);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [groupData, matchData] = await Promise.all([
        request("/group-dating/groups"),
        request("/group-dating/matches"),
      ]);
      setGroups(groupData);
      setMatches(matchData.matches ?? []);
      setActiveGroup((current) => current || groupData[0]?.id || "");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load group dating."); }
    finally { setLoading(false); }
  }, [request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const refreshGroupMembers = useCallback(async (groupId: string) => {
    if (!groupId) { setGroupMembers([]); return; }
    const data = await request(`/group-dating/groups/${groupId}/people`);
    setGroupMembers(data.members ?? []);
  }, [request]);

  useEffect(() => {
    if (!activeGroup) { setGroupMembers([]); return; }
    void refreshGroupMembers(activeGroup).catch((e) => {
      setError(e instanceof Error ? e.message : "Could not load group members.");
    });
  }, [activeGroup, refreshGroupMembers]);

  const removeGroupMember = (memberId: string, memberName: string) => {
    if (!activeGroup) return;
    Alert.alert("Remove group member?", `${memberName} will leave this group and its pending invite codes will be revoked.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: async () => {
        try {
          await request(`/group-dating/groups/${activeGroup}/members/${memberId}`, { method: "DELETE" });
          await refreshGroupMembers(activeGroup);
          await refresh();
        } catch (e) { setError(e instanceof Error ? e.message : "Could not remove group member."); }
      } },
    ]);
  };

  const createGroup = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const data = await request("/group-dating/groups", { method: "POST", body: JSON.stringify({
        groupType, name: groupName, city, activity, activityAt, activityLocation,
      }) });
      setCreatedInvite(data.inviteCode);
      setActiveGroup(data.id);
      await refresh();
      Alert.alert("Your group is ready", "Invite your friend using the invite code shown on this screen.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create your group."); }
    finally { setBusy(false); }
  };

  const createInvite = async (groupId: string) => {
    try {
      const data = await request(`/group-dating/groups/${groupId}/invites`, { method: "POST", body: "{}" });
      setCreatedInvite(data.inviteCode);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create invite."); }
  };

  const acceptInvite = async () => {
    if (!inviteCode.trim() || busy) return;
    setBusy(true);
    try {
      await request(`/group-dating/invites/${inviteCode.trim()}/accept`, { method: "POST", body: "{}" });
      setInviteCode(""); setCreatedInvite(""); await refresh();
      Alert.alert("Invite accepted", "You have joined the group.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not accept invite."); }
    finally { setBusy(false); }
  };

  const discover = async () => {
    if (!activeGroup) { setError("Create or join a group first."); return; }
    try {
      const data = await request("/group-dating/discover");
      setCandidates(data.groups ?? []);
      if (!data.groups?.length) setError("No new groups are available in your city yet.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not find groups."); }
  };

  const likeGroup = async (candidateId: string) => {
    if (!activeGroup || busy) return;
    setBusy(true);
    try {
      const data = await request(`/group-dating/groups/${activeGroup}/like`, { method: "POST", body: JSON.stringify({ toGroupId: candidateId }) });
      setCandidates((current) => current.filter((group) => group.id !== candidateId));
      if (data.matched) { Alert.alert("It's a group match!", "You can now chat together."); await refresh(); }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send group like."); }
    finally { setBusy(false); }
  };

  const openMatch = useCallback(async (matchId: string) => {
    setActiveMatch(matchId);
    setError("");
    try {
      const [messageData, peopleData, requestData] = await Promise.all([
        request(`/group-dating/matches/${matchId}/messages`),
        request(`/group-dating/matches/${matchId}/people`),
        request(`/group-dating/matches/${matchId}/direct-chat-requests`),
      ]);
      setMessages(messageData.messages ?? []);
      setMatchPeople(peopleData.members ?? []);
      setDirectChatRequests(requestData.requests ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open group chat."); }
  }, [request]);

  useEffect(() => {
    if (!params.matchId) return;
    void openMatch(params.matchId);
  }, [params.matchId, openMatch]);

  useEffect(() => {
    if (!activeMatch || !token) return;
    const socketUrl = API.replace(/^https:/, "wss:").replace(/^http:/, "ws:").replace(/\/$/, "") + "/ws";
    const socket = new WebSocket(socketUrl);
    socket.onopen = () => socket.send(JSON.stringify({ type: "auth", token }));
    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(String(event.data));
        if (payload.type === "authed") {
          socket.send(JSON.stringify({ type: "subscribe_group", groupMatchId: activeMatch }));
        } else if (payload.type === "new_group_message" && payload.groupMatchId === activeMatch && payload.message) {
          setMessages((current) => current.some((item) => item.id === payload.message.id)
            ? current
            : [...current, payload.message]);
        }
      } catch {
        // Ignore malformed socket events; the authenticated polling fallback remains active.
      }
    };
    return () => socket.close();
  }, [activeMatch, token]);

  useEffect(() => {
    if (!activeMatch) return;
    const interval = setInterval(() => {
      void request(`/group-dating/matches/${activeMatch}/messages`)
        .then((data) => setMessages(data.messages ?? []))
        .catch(() => undefined);
    }, 5000);
    return () => clearInterval(interval);
  }, [activeMatch, request]);

  const sendMessage = async () => {
    const text = message.trim();
    if (!text || !activeMatch || busy) return;
    setBusy(true);
    try {
      const data = await request(`/group-dating/matches/${activeMatch}/messages`, { method: "POST", body: JSON.stringify({ text }) });
      setMessages((current) => current.some((item) => item.id === data.id) ? current : [...current, data]); setMessage("");
    } catch (e) { setError(e instanceof Error ? e.message : "Message could not be sent."); }
    finally { setBusy(false); }
  };

  const requestDirectChat = async (recipientId: string) => {
    if (!activeMatch || busy) return;
    setBusy(true);
    try {
      await request(`/group-dating/matches/${activeMatch}/direct-chat-requests`, {
        method: "POST",
        body: JSON.stringify({ recipientId }),
      });
      const data = await request(`/group-dating/matches/${activeMatch}/direct-chat-requests`);
      setDirectChatRequests(data.requests ?? []);
      Alert.alert("Request sent", "They can accept or decline your private chat invitation.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send private chat request.");
      try {
        const data = await request(`/group-dating/matches/${activeMatch}/direct-chat-requests`);
        setDirectChatRequests(data.requests ?? []);
      } catch {}
    } finally { setBusy(false); }
  };

  const respondDirectChat = async (requestId: string, accept: boolean) => {
    if (!activeMatch || busy) return;
    setBusy(true);
    try {
      const result = await request(`/group-dating/matches/${activeMatch}/direct-chat-requests/${requestId}/respond`, {
        method: "POST",
        body: JSON.stringify({ accept }),
      });
      const data = await request(`/group-dating/matches/${activeMatch}/direct-chat-requests`);
      setDirectChatRequests(data.requests ?? []);
      if (result.accepted && result.matchId) {
        router.push({ pathname: "/match/[matchId]", params: { matchId: result.matchId } });
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not respond to private chat request."); }
    finally { setBusy(false); }
  };

  const reportMember = (reportedId: string) => Alert.alert(
    "Report this member?",
    "A report will be sent to KINN moderation for review.",
    [
      { text: "Cancel", style: "cancel" },
      { text: "Report", style: "destructive", onPress: async () => {
        try {
          await request(`/group-dating/matches/${activeMatch}/report`, {
            method: "POST",
            body: JSON.stringify({ reportedId, reason: "Inappropriate behavior" }),
          });
          Alert.alert("Report submitted", "Thank you for helping keep KINN safe.");
        } catch (e) { setError(e instanceof Error ? e.message : "Could not submit report."); }
      } },
    ],
  );

  const leaveGroup = (groupId: string) => Alert.alert("Leave this group?", "You will no longer be able to use this group's matches or invitations.", [
    { text: "Cancel", style: "cancel" },
    { text: "Leave group", style: "destructive", onPress: async () => {
      try { await request(`/group-dating/groups/${groupId}/membership`, { method: "DELETE" }); setActiveGroup(""); await refresh(); }
      catch (e) { setError(e instanceof Error ? e.message : "Could not leave group."); }
    } },
  ]);

  const card = { backgroundColor: colors.card, borderColor: colors.border };
  const input = { backgroundColor: colors.secondary, color: colors.foreground, borderColor: colors.border };
  const action = (label: string, onPress: () => void, disabled = false) => (
    <Pressable onPress={onPress} disabled={disabled || busy} style={[styles.button, { backgroundColor: colors.primary, opacity: disabled || busy ? 0.55 : 1 }]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()}><Feather name="arrow-left" size={23} color={colors.foreground} /></Pressable>
        <View style={{ flex: 1 }}><Text style={[styles.heading, { color: colors.foreground }]}>Double Date & Hangouts</Text><Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Meet people together</Text></View>
        <Pressable onPress={() => void refresh()}><Feather name="refresh-cw" size={19} color={colors.primary} /></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32, gap: 14 }}>
        {!!error && <View style={[styles.notice, { borderColor: "#B85B5B" }]}><Text style={{ color: "#E58A8A", flex: 1 }}>{error}</Text><Pressable onPress={() => setError("")}><Feather name="x" color={colors.foreground} size={18}/></Pressable></View>}
        {loading ? <ActivityIndicator color={colors.primary} size="large" /> : <>
          <View style={[styles.panel, card]}>
            <Text style={[styles.section, { color: colors.foreground }]}>Your groups</Text>
            {groups.length === 0 ? <Text style={{ color: colors.mutedForeground }}>Start a Double Date with one friend or plan a Group Hangout.</Text> : groups.map((group) => (
              <Pressable key={group.id} onPress={() => setActiveGroup(group.id)} style={[styles.groupRow, { borderColor: activeGroup === group.id ? colors.primary : colors.border }]}>
                <View style={{ flex: 1 }}><Text style={{ color: colors.foreground, fontWeight: "700" }}>{group.name}</Text><Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{group.groupType === "pair" ? "Double Date" : "Group Hangout"} · {group.city} · {group.memberCount} members</Text></View>
                <Feather name={activeGroup === group.id ? "check-circle" : "circle"} color={colors.primary} size={20}/>
              </Pressable>
            ))}
            {groups.length > 0 && activeGroup ? <View style={styles.inline}>{action("Invite a friend", () => void createInvite(activeGroup))}<Pressable onPress={() => leaveGroup(activeGroup)}><Text style={{ color: "#E08080", padding: 12 }}>Leave</Text></Pressable></View> : null}
            {activeGroup ? <View style={{ gap: 8 }}>
              <Text style={{ color: colors.foreground, fontWeight: "800" }}>Group members</Text>
              {groupMembers.map((member) => <View key={member.id} style={styles.directChatRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>{member.name}{member.id === userId ? " (you)" : ""}</Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{member.role === "owner" ? "Group owner" : "Member"}</Text>
                </View>
                {groups.find((group) => group.id === activeGroup)?.myRole === "owner" && member.id !== userId
                  ? <Pressable onPress={() => removeGroupMember(member.id, member.name)}><Text style={{ color: "#E08080", fontSize: 12 }}>Remove</Text></Pressable>
                  : null}
              </View>)}
            </View> : null}
            {createdInvite ? <View style={[styles.inviteBox, { backgroundColor: colors.secondary }]}><Text style={{ color: colors.foreground, fontWeight: "700" }}>Invite code</Text><Text selectable style={{ color: colors.primary, fontSize: 18, fontWeight: "800", letterSpacing: 1 }}>{createdInvite}</Text><Pressable onPress={() => Share.share({ message: `Join my KINN group with invite code: ${createdInvite}` })}><Text style={{ color: colors.foreground }}>Share invite</Text></Pressable></View> : null}
          </View>

          <View style={[styles.panel, card]}>
            <Text style={[styles.section, { color: colors.foreground }]}>Create a group</Text>
            <View style={styles.inline}>
              {(["pair", "hangout"] as const).map((type) => <Pressable key={type} onPress={() => setGroupType(type)} style={[styles.mode, { backgroundColor: groupType === type ? colors.primary : colors.secondary }]}><Text style={{ color: groupType === type ? "#111" : colors.foreground, fontWeight: "700" }}>{type === "pair" ? "Double Date" : "Group Hangout"}</Text></Pressable>)}
            </View>
            <TextInput value={groupName} onChangeText={setGroupName} placeholder="Group name (optional)" placeholderTextColor={colors.mutedForeground} style={[styles.input, input]}/>
            <TextInput value={city} onChangeText={setCity} placeholder="City (required)" placeholderTextColor={colors.mutedForeground} style={[styles.input, input]}/>
            {groupType === "hangout" ? <>
              <TextInput value={activity} onChangeText={setActivity} placeholder="Activity (e.g. coffee, live music)" placeholderTextColor={colors.mutedForeground} style={[styles.input, input]}/>
              <TextInput value={activityAt} onChangeText={setActivityAt} placeholder="Date & time (ISO, e.g. 2026-12-10T18:00:00)" placeholderTextColor={colors.mutedForeground} style={[styles.input, input]}/>
              <TextInput value={activityLocation} onChangeText={setActivityLocation} placeholder="Meeting area (optional)" placeholderTextColor={colors.mutedForeground} style={[styles.input, input]}/>
            </> : null}
            {action("Create group", () => void createGroup())}
          </View>

          <View style={[styles.panel, card]}>
            <Text style={[styles.section, { color: colors.foreground }]}>Join a friend's group</Text>
            <TextInput value={inviteCode} onChangeText={setInviteCode} autoCapitalize="none" placeholder="Paste invite code" placeholderTextColor={colors.mutedForeground} style={[styles.input, input]}/>
            {action("Accept invitation", () => void acceptInvite(), !inviteCode.trim())}
          </View>

          <View style={[styles.panel, card]}>
            <View style={styles.inline}><Text style={[styles.section, { color: colors.foreground, flex: 1 }]}>Discover groups</Text>{action("Find groups", () => void discover(), !activeGroup)}</View>
            {candidates.map((candidate) => <View key={candidate.id} style={[styles.candidate, { borderColor: colors.border }]}>
              <Text style={{ color: colors.foreground, fontWeight: "800" }}>{candidate.name}</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{candidate.groupType === "pair" ? "Double Date" : "Group Hangout"} · {candidate.city} · {candidate.memberCount} members</Text>
              {!!candidate.activity && <Text style={{ color: colors.foreground }}>{candidate.activity}{candidate.activityAt ? ` · ${new Date(candidate.activityAt).toLocaleString()}` : ""}</Text>}
              <Text style={{ color: colors.mutedForeground }}>With {candidate.members.map((member) => member.name).join(", ")}</Text>
              {action("Like this group", () => void likeGroup(candidate.id))}
            </View>)}
          </View>

          <View style={[styles.panel, card]}>
            <Text style={[styles.section, { color: colors.foreground }]}>Group matches</Text>
            {matches.length === 0 ? <Text style={{ color: colors.mutedForeground }}>When another group likes yours back, your shared chat will appear here.</Text> : matches.map((match) => <Pressable key={match.id} onPress={() => void openMatch(match.id)} style={[styles.groupRow, { borderColor: colors.border }]}><Text style={{ color: colors.foreground, flex: 1 }}>Group match · {new Date(match.createdAt).toLocaleDateString()}</Text><Feather name="message-circle" color={colors.primary} size={20}/></Pressable>)}
          </View>

          {activeMatch ? <View style={[styles.panel, card]}>
            <View style={styles.inline}><Text style={[styles.section, { color: colors.foreground, flex: 1 }]}>Group chat</Text><Pressable onPress={() => setActiveMatch("")}><Text style={{ color: colors.primary }}>Close</Text></Pressable></View>
            {messages.map((item) => <View key={item.id} style={[styles.message, { backgroundColor: item.senderId === userId ? colors.secondary : colors.background, alignSelf: item.senderId === userId ? "flex-end" : "flex-start" }]}><Text style={{ color: colors.foreground }}>{item.text}</Text><Text style={{ color: colors.mutedForeground, fontSize: 10 }}>{new Date(item.createdAt).toLocaleTimeString()}</Text>{item.senderId !== userId ? <Pressable onPress={() => reportMember(item.senderId)}><Text style={{ color: "#E08080", fontSize: 11 }}>Report</Text></Pressable> : null}</View>)}
            <View style={[styles.directChats, { borderTopColor: colors.border }]}>
              <Text style={{ color: colors.foreground, fontWeight: "800" }}>Start a private conversation</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Send an invitation to someone in the other group. A private chat opens only if they accept.</Text>
              {matchPeople.map((person) => {
                const existing = directChatRequests.find((item) => item.otherUserId === person.id && item.direction === "outgoing" && item.status === "pending");
                const incoming = directChatRequests.find((item) => item.otherUserId === person.id && item.direction === "incoming" && item.status === "pending");
                return <View key={person.id} style={styles.directChatRow}>
                  <Text style={{ color: colors.foreground, flex: 1 }}>{person.name}</Text>
                  <Pressable onPress={() => reportMember(person.id)} accessibilityRole="button" accessibilityLabel={`Report ${person.name}`}>
                    <Text style={{ color: "#E08080", fontSize: 12 }}>Report</Text>
                  </Pressable>
                  {incoming ? <View style={styles.inline}>
                    <Pressable onPress={() => void respondDirectChat(incoming.id, true)}><Text style={{ color: colors.primary, fontWeight: "800" }}>Accept</Text></Pressable>
                    <Pressable onPress={() => void respondDirectChat(incoming.id, false)}><Text style={{ color: "#E08080" }}>Decline</Text></Pressable>
                  </View> : existing ? <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Request sent</Text> : <Pressable onPress={() => void requestDirectChat(person.id)} disabled={busy}><Text style={{ color: colors.primary, fontWeight: "800" }}>Ask to chat</Text></Pressable>}
                </View>;
              })}
            </View>
            <View style={styles.inline}><TextInput value={message} onChangeText={setMessage} placeholder="Write a message" placeholderTextColor={colors.mutedForeground} style={[styles.input, input, { flex: 1 }]}/>{action("Send", () => void sendMessage(), !message.trim())}</View>
          </View> : null}
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1 },
  heading: { fontSize: 20, fontWeight: "800" },
  panel: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 12 },
  section: { fontSize: 17, fontWeight: "800" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, minHeight: 46 },
  button: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#111", fontWeight: "800" },
  inline: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  mode: { flex: 1, padding: 11, borderRadius: 12, alignItems: "center" },
  groupRow: { flexDirection: "row", alignItems: "center", padding: 12, borderWidth: 1, borderRadius: 12, gap: 10 },
  inviteBox: { borderRadius: 12, padding: 12, gap: 8 },
  candidate: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  notice: { borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center" },
  message: { maxWidth: "88%", borderRadius: 12, padding: 10, gap: 4, marginVertical: 4 },
  directChats: { borderTopWidth: 1, paddingTop: 12, marginTop: 8, gap: 10 },
  directChatRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
});

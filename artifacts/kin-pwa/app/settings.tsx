import { Feather } from "@expo/vector-icons";
import { useGetMe, useUpdateMe } from "@workspace/api-client-react";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system";
import { ActivityIndicator, Alert, ScrollView, Share, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { Colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";
import { changeLanguage, getCurrentLanguage, type SupportedLanguage, useTranslation } from "@workspace/i18n";

const apiBaseUrl = process.env.EXPO_PUBLIC_API_URL ?? process.env.VITE_API_URL ?? (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "https://kin-x81d.onrender.com");

type NotificationPreferences = { messageNotificationsEnabled: boolean; activityNotificationsEnabled: boolean; pushNotificationsEnabled: boolean };

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return <View style={styles.section}>
    <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{title}</Text>{subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}</View>
    <View style={styles.sectionBody}>{children}</View>
  </View>;
}

function SettingRow({ icon, title, description, children, onPress }: { icon: keyof typeof Feather.glyphMap; title: string; description?: string; children?: React.ReactNode; onPress?: () => void }) {
  const content = <>
    <Feather name={icon} size={19} color={Colors.boneDim} />
    <View style={styles.rowText}><Text style={styles.rowTitle}>{title}</Text>{description ? <Text style={styles.rowDescription}>{description}</Text> : null}</View>
    {children ?? (onPress ? <Feather name="chevron-right" size={18} color={Colors.boneDim} /> : null)}
  </>;
  return onPress
    ? <TouchableOpacity onPress={onPress} activeOpacity={0.75} style={styles.row}>{content}</TouchableOpacity>
    : <View style={styles.row}>{content}</View>;
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { token, signOut, user } = useAuth();
  const { data: profile, isLoading, refetch } = useGetMe({ query: { enabled: !!token } } as any);
  const { mutate: updateMe } = useUpdateMe();
  const [language, setLanguage] = useState<SupportedLanguage>(getCurrentLanguage());
  const [readReceipts, setReadReceipts] = useState(false);
  const [hideFromPeople, setHideFromPeople] = useState(false);
  const [incognito, setIncognito] = useState(false);
  const [freeTonight, setFreeTonight] = useState(false);
  const [passportCity, setPassportCity] = useState<string | null>(null);
  const [passportDestination, setPassportDestination] = useState("");
  const [snoozedUntil, setSnoozedUntil] = useState<string | null>(null);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences | null>(null);
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [phoneToBlock, setPhoneToBlock] = useState("");
  const [blockedContacts, setBlockedContacts] = useState<{id:string;blockedPhone:string}[]>([]);
  const [saving, setSaving] = useState(false);
  const [verifyingSelfie, setVerifyingSelfie] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setReadReceipts(Boolean((profile as any).readReceiptsEnabled));
    setHideFromPeople(Boolean((profile as any).hideFromPeople));
    setIncognito(Boolean((profile as any).isIncognito));
    setFreeTonight(Boolean((profile as any).isFreeTonight));
    setPassportCity((profile as any).passportCity ?? null);
    setPassportDestination((profile as any).passportCity ?? "");
    setSnoozedUntil((profile as any).discoverySnoozedUntil ?? null);
    if ((profile as any).language === "en" || (profile as any).language === "rw") setLanguage((profile as any).language);
  }, [profile]);

  const loadAuxiliary = useCallback(async () => {
    if (!token) return;
    const headers = { Authorization: `Bearer ${token}` };
    const [prefs, blocked] = await Promise.all([
      fetch(`${apiBaseUrl}/api/notifications/preferences`, { headers }).catch(() => null),
      fetch(`${apiBaseUrl}/api/contacts/blocked`, { headers }).catch(() => null),
    ]);
    if (prefs?.ok) setNotificationPrefs(await prefs.json());
    if (blocked?.ok) { const data = await blocked.json(); if (Array.isArray(data.contacts)) setBlockedContacts(data.contacts); }
  }, [token]);
  useEffect(() => { void loadAuxiliary(); }, [loadAuxiliary]);

  const patchMe = (payload: Record<string, unknown>, rollback: () => void) => {
    updateMe({ data: payload } as any, { onSuccess: () => { void refetch(); }, onError: () => { rollback(); Alert.alert("Couldn't save setting", "Please try again."); } } as any);
  };
  const togglePrivacy = async (key: "readReceiptsEnabled" | "hideFromPeople", value: boolean) => {
    const setter = key === "readReceiptsEnabled" ? setReadReceipts : setHideFromPeople;
    const previous = key === "readReceiptsEnabled" ? readReceipts : hideFromPeople;
    setter(value);
    patchMe({ [key]: value }, () => setter(previous));
  };
  const toggleIncognito = async (value: boolean) => {
    const previous = incognito; setIncognito(value);
    try {
      const response = await fetch(`${apiBaseUrl}/api/me/privacy`, { method: "PATCH", headers: { "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body: JSON.stringify({ isIncognito:value }) });
      if (!response.ok) throw new Error("save failed");
      await refetch();
    } catch { setIncognito(previous); Alert.alert("Couldn't save setting", "Please try again."); }
  };
  const toggleFreeTonight = async (value: boolean) => {
    const previous = freeTonight; setFreeTonight(value);
    try {
      const response = await fetch(`${apiBaseUrl}/api/me/free-tonight`, { method:"PATCH", headers: { "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body:JSON.stringify({ isFreeTonight:value }) });
      if (!response.ok) throw new Error("save failed");
    } catch { setFreeTonight(previous); Alert.alert("Couldn't save setting", "Please try again."); }
  };
  const updateNotifications = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!token || !notificationPrefs || savingNotifications) return;
    const previous = notificationPrefs; setNotificationPrefs({ ...previous, [key]:value }); setSavingNotifications(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/notifications/preferences`, { method:"PATCH", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body:JSON.stringify({ [key]:value }) });
      if (!response.ok) throw new Error("save failed");
      setNotificationPrefs(await response.json());
    } catch { setNotificationPrefs(previous); Alert.alert("Couldn't save notification preference", "Please try again."); }
    finally { setSavingNotifications(false); }
  };
  const snooze = () => {
    const active = Boolean(snoozedUntil && new Date(snoozedUntil).getTime() > Date.now());
    Alert.alert("Discovery pause", "Your profile is hidden from new discovery during this period. Existing matches and chats remain available.", [
      ...(!active ? [24,72,168].map(hours => ({ text: hours === 24 ? "24 hours" : hours === 72 ? "3 days" : "7 days", onPress: () => void updateSnooze(hours) })) : []),
      ...(active ? [{ text:"Turn snooze off", onPress:() => void updateSnooze(null) }] : []),
      { text:"Cancel", style:"cancel" as const },
    ]);
  };
  const updateSnooze = async (durationHours: number | null) => {
    setSaving(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/me/snooze`, { method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body:JSON.stringify({ durationHours }) });
      if (!response.ok) throw new Error("save failed");
      const data = await response.json(); setSnoozedUntil(data.discoverySnoozedUntil ?? null); await refetch();
    } catch { Alert.alert("Couldn't update discovery", "Please try again."); }
    finally { setSaving(false); }
  };
  const activatePassport = async (city: string) => {
    setSaving(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/me/passport`, { method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body:JSON.stringify({ city }) });
      if (!response.ok) throw new Error("activation failed");
      const data = await response.json();
      if (data.ussdDialerUrl) Alert.alert("Payment required", "Continue using the payment prompt on your device.");
      else { setPassportCity(data.passportCity ?? city); await refetch(); }
    } catch { Alert.alert("Passport unavailable", "Please try again."); }
    finally { setSaving(false); }
  };
  const blockPhone = async () => {
    if (!phoneToBlock.trim()) return;
    setSaving(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/contacts/block`, { method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body:JSON.stringify({ phoneNumber:phoneToBlock.trim() }) });
      if (!response.ok) throw new Error("block failed");
      const data = await response.json(); setBlockedContacts(Array.isArray(data.contacts) ? data.contacts : []); setPhoneToBlock("");
    } catch { Alert.alert("Couldn't block contact", "Check the number and try again."); }
    finally { setSaving(false); }
  };
  const unblock = async (id: string) => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/contacts/block/${id}`, { method:"DELETE", headers:{ Authorization:`Bearer ${token}` } });
      if (!response.ok) throw new Error("unblock failed");
      setBlockedContacts(current => current.filter(item => item.id !== id));
    } catch { Alert.alert("Couldn't unblock contact", "Please try again."); }
  };
  const handleVerifySelfie = async () => {
    if (!token || verifyingSelfie) return;
    setVerifyingSelfie(true);
    try {
      const capture = await ImagePicker.launchCameraAsync({ mediaTypes:["images"], cameraType:ImagePicker.CameraType.front, allowsEditing:true, aspect:[1,1], quality:0.8, exif:false });
      if (capture.canceled || !capture.assets?.[0]?.uri) return;
      const compressed = await ImageManipulator.manipulateAsync(capture.assets[0].uri,[{resize:{width:800,height:800}}],{compress:0.72,format:ImageManipulator.SaveFormat.JPEG,base64:false});
      const uploadUrlRes = await fetch(`${apiBaseUrl}/api/me/verify-selfie/upload-url`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({})});
      if (!uploadUrlRes.ok) throw new Error("SELFIE_UPLOAD_URL_FAILED");
      const {uploadUrl,path} = await uploadUrlRes.json();
      const base64 = await FileSystem.readAsStringAsync(compressed.uri,{encoding:"base64"});
      const bytes = Uint8Array.from(atob(base64),(character)=>character.charCodeAt(0));
      const uploadRes = await fetch(uploadUrl,{method:"PUT",headers:{"Content-Type":"image/jpeg"},body:bytes});
      if (!uploadRes.ok) throw new Error("SELFIE_UPLOAD_FAILED");
      const submitRes = await fetch(`${apiBaseUrl}/api/me/verify-selfie`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({path})});
      if (!submitRes.ok) throw new Error("SELFIE_SUBMISSION_FAILED");
      await refetch();
      Alert.alert("Verification submitted","Your selfie is submitted for review.");
    } catch { Alert.alert("Verification failed","We couldn't submit your selfie. Please try again."); }
    finally { setVerifyingSelfie(false); }
  };

  const requestPasswordReset = async () => {
    const email = token ? (await supabase.auth.getUser()).data.user?.email : null;
    if (!email) { Alert.alert("Email unavailable", "This account does not have an email address available for password recovery."); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: "https://app.kinn.ink/reset-password" });
    if (error) Alert.alert("Couldn't send reset email", error.message);
    else Alert.alert("Check your email", `We sent a password reset link to ${email}.`);
  };

  const requestEmailChange = async () => {
    const nextEmail = newEmail.trim().toLowerCase();
    if (!nextEmail || !nextEmail.includes("@")) { Alert.alert("Enter a valid email", "Please check the email address and try again."); return; }
    setSavingEmail(true);
    try {
      const { error } = await supabase.auth.updateUser({ email: nextEmail });
      if (error) throw error;
      Alert.alert("Confirm your new email", "Supabase has sent a confirmation link. Your account email changes after you confirm it.");
      setNewEmail("");
    } catch (error: any) {
      Alert.alert("Couldn't update email", error?.message ?? "Please try again.");
    } finally { setSavingEmail(false); }
  };

  const openHelp = (topic: "account" | "privacy" | "safety" | "technical") => {
    const help: Record<typeof topic, {title:string;body:string}> = {
      account: { title:"Account help", body:"Your KINN account is secured through Supabase. Use Change password to receive a secure reset link. Email changes require confirmation. Keep your sign-in email and recovery access up to date." },
      privacy: { title:"Privacy controls", body:"Use Privacy to manage read receipts, hide your profile from People and block contacts. Use Discovery and visibility to manage Incognito and Snooze. Changes should be checked after saving." },
      safety: { title:"Safety on KINN", body:"Do not share passwords or verification codes. Block contacts you do not want to interact with. If someone threatens, harasses or impersonates you, report the issue so the KINN team can review it." },
      technical: { title:"Technical help", body:"If a feature fails, include the screen name, what you were trying to do, what happened, and the time it happened. Do not include passwords, access tokens or verification codes." },
    };
    Alert.alert(help[topic].title, help[topic].body);
  };
  const reportProblem = async () => {
    await Share.share({ title:"Report a KINN problem", message:"KINN support request\n\nScreen / feature:\nWhat I expected:\nWhat happened:\nApproximate time:\n\nPlease do not include passwords, access tokens or verification codes." });
  };

  const setAppLanguage = async (next: SupportedLanguage) => {
    const previous = language; setLanguage(next);
    await changeLanguage(next);
    patchMe({ language:next }, () => setLanguage(previous));
  };

  const preferenceSwitch = (value: boolean, onValueChange: (value:boolean)=>void) => <Switch value={value} onValueChange={onValueChange} trackColor={{ false:"#555", true:Colors.trust }} thumbColor={value ? Colors.night : "#eee"} />;
  const activeSnooze = Boolean(snoozedUntil && new Date(snoozedUntil).getTime() > Date.now());

  return <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
    <View style={styles.header}>
      <TouchableOpacity onPress={() => router.back()} style={styles.back}><Feather name="arrow-left" size={22} color={Colors.bone} /></TouchableOpacity>
      <View style={{flex:1}}><Text style={styles.heading}>Settings</Text><Text style={styles.subheading}>Manage your KINN account and experience</Text></View>
    </View>
    {isLoading ? <View style={styles.loading}><ActivityIndicator color={Colors.trust} size="large" /></View> : <ScrollView contentContainerStyle={{padding:16,paddingBottom:insets.bottom+40}}>
      <Section title="Account" subtitle="Sign-in details and account access">
        <SettingRow icon="mail" title="Email address" description={token ? "Your verified sign-in email" : "Not signed in"} />
        <Text style={styles.accountValue}>{user?.email ?? "No email address is linked to this account"}</Text>
        <Text style={styles.inlineTitle}>Change email address</Text>
        <View style={styles.inlineInputRow}><TextInput value={newEmail} onChangeText={setNewEmail} placeholder="New email address" placeholderTextColor={Colors.boneDim} keyboardType="email-address" autoCapitalize="none" style={styles.input}/><TouchableOpacity onPress={()=>void requestEmailChange()} disabled={savingEmail || !newEmail.trim()} style={styles.smallButton}>{savingEmail ? <ActivityIndicator color={Colors.night}/> : <Text style={styles.smallButtonText}>Update</Text>}</TouchableOpacity></View>
        <SettingRow icon="smartphone" title="Phone number" description={user?.phone ?? (profile as any)?.phoneNumber ?? "No phone number linked"} />
        <SettingRow icon="lock" title="Change password" description="Receive a secure password-reset link by email" onPress={()=>void requestPasswordReset()} />
        <SettingRow icon="user" title="Edit profile" description="Photos, bio, interests and personal details" onPress={() => router.push("/(tabs)/profile")} />
        <SettingRow icon="log-out" title="Log out" description="Sign out of this device" onPress={() => Alert.alert("Log out?", "You can sign in again at any time.", [{text:"Cancel",style:"cancel"},{text:"Log out",style:"destructive",onPress:()=>void signOut()}])} />
      </Section>
      <Section title="Privacy" subtitle="Choose what other people can see">
        <SettingRow icon="check-circle" title="Read receipts" description="Let people know when you've read their messages">{preferenceSwitch(readReceipts,v=>void togglePrivacy("readReceiptsEnabled",v))}</SettingRow>
        <SettingRow icon="eye-off" title="Hide from People" description="Keep your profile out of regular discovery">{preferenceSwitch(hideFromPeople,v=>void togglePrivacy("hideFromPeople",v))}</SettingRow>
        <View style={styles.inlineForm}><Text style={styles.inlineTitle}>Block contacts by phone number</Text><View style={styles.inlineInputRow}><TextInput value={phoneToBlock} onChangeText={setPhoneToBlock} placeholder="+country code and number" placeholderTextColor={Colors.boneDim} keyboardType="phone-pad" style={styles.input}/><TouchableOpacity onPress={() => void blockPhone()} disabled={saving || !phoneToBlock.trim()} style={styles.smallButton}><Text style={styles.smallButtonText}>Block</Text></TouchableOpacity></View>
          {blockedContacts.map(contact=><View key={contact.id} style={styles.blockedRow}><Text style={styles.rowDescription}>{contact.blockedPhone}</Text><TouchableOpacity onPress={()=>void unblock(contact.id)}><Text style={styles.linkText}>Unblock</Text></TouchableOpacity></View>)}
        </View>
      </Section>
      <Section title="Notifications" subtitle="Choose which activity can alert you">
        {notificationPrefs ? <>
          <SettingRow icon="message-circle" title="Chat messages">{preferenceSwitch(notificationPrefs.messageNotificationsEnabled,v=>void updateNotifications("messageNotificationsEnabled",v))}</SettingRow>
          <SettingRow icon="heart" title="Likes and Social activity">{preferenceSwitch(notificationPrefs.activityNotificationsEnabled,v=>void updateNotifications("activityNotificationsEnabled",v))}</SettingRow>
          <SettingRow icon="bell" title="Push alerts on this device">{preferenceSwitch(notificationPrefs.pushNotificationsEnabled,v=>void updateNotifications("pushNotificationsEnabled",v))}</SettingRow>
          {savingNotifications ? <ActivityIndicator color={Colors.trust}/> : null}
        </> : <Text style={styles.rowDescription}>Loading notification preferences…</Text>}
        <SettingRow icon="activity" title="View notifications" description="See recent likes, messages and Social activity" onPress={() => router.push("/notifications")} />
      </Section>
      <Section title="Discovery and visibility" subtitle="Control when and how you appear">
        <SettingRow icon="shield" title="Incognito mode" description="Use KINN with additional profile visibility controls">{preferenceSwitch(incognito,v=>void toggleIncognito(v))}</SettingRow>
        <SettingRow icon="moon" title="Free Tonight" description="Show that you're available tonight">{preferenceSwitch(freeTonight,v=>void toggleFreeTonight(v))}</SettingRow>
        <SettingRow icon="pause-circle" title={activeSnooze ? "Discovery is snoozed" : "Snooze discovery"} description={activeSnooze ? `Until ${new Date(snoozedUntil!).toLocaleString()}` : "Pause new discovery for 24 hours, 3 days or 7 days"} onPress={snooze} />
      </Section>
      <Section title="More KINN features" subtitle="Open dedicated experiences without crowding Discover">
        <SettingRow icon="zap" title="8 PM Rush" description="Join the scheduled evening connection experience" onPress={()=>router.push("/rush" as any)} />
        <SettingRow icon="heart" title="Marriage Room" description="Explore intentional connections and marriage-minded introductions" onPress={()=>router.push("/(tabs)/serious")} />
        <SettingRow icon="heart" title="Secret Crush" description="Use the private crush experience" onPress={()=>router.push("/crush" as any)} />
      </Section>
      <Section title="Language" subtitle="Choose the language used in the app">
        <View style={styles.choiceRow}>
          {(["en","rw"] as const).map(value=><TouchableOpacity key={value} onPress={()=>void setAppLanguage(value)} style={[styles.choice,language===value&&styles.choiceActive]}><Text style={[styles.choiceText,language===value&&styles.choiceTextActive]}>{value==="en"?"English":"Kinyarwanda"}</Text></TouchableOpacity>)}
        </View>
      </Section>
      <Section title="Travel Passport" subtitle="Explore connections in a destination you choose">
        <View style={styles.inlineInputRow}>
          <TextInput value={passportDestination} onChangeText={setPassportDestination} placeholder="Enter any destination" placeholderTextColor={Colors.boneDim} style={styles.input} autoCapitalize="words" />
          <TouchableOpacity onPress={() => void activatePassport(passportDestination.trim())} disabled={saving || !passportDestination.trim()} style={[styles.smallButton, { opacity: saving || !passportDestination.trim() ? 0.55 : 1 }]}>
            {saving ? <ActivityIndicator color={Colors.night} /> : <Text style={styles.smallButtonText}>Explore</Text>}
          </TouchableOpacity>
        </View>
        {passportCity ? <Text style={styles.rowDescription}>Active destination: {passportCity}</Text> : <Text style={styles.rowDescription}>No travel destination is currently active.</Text>}
      </Section>
      <Section title="Verification" subtitle="Build trust with the KINN community">
        <SettingRow icon="check-square" title="Selfie verification" description={(profile as any)?.selfieStatus==="verified"?"Your profile is verified":(profile as any)?.selfieStatus==="pending"?"Your verification is under review":"Verification helps people trust your profile"} onPress={()=>void handleVerifySelfie()} />
        {verifyingSelfie ? <ActivityIndicator color={Colors.trust}/> : null}
      </Section>
      <Section title="Help and support" subtitle="Answers and ways to report a problem">
        <SettingRow icon="user" title="Account and sign-in help" onPress={()=>openHelp("account")} />
        <SettingRow icon="shield" title="Privacy settings help" onPress={()=>openHelp("privacy")} />
        <SettingRow icon="heart" title="Safety on KINN" onPress={()=>openHelp("safety")} />
        <SettingRow icon="tool" title="Technical support" onPress={()=>openHelp("technical")} />
        <SettingRow icon="message-square" title="Report a problem" description="Prepare a support request to send using your email or messaging app" onPress={()=>void reportProblem()} />
      </Section>
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  container:{flex:1,backgroundColor:Colors.night}, header:{flexDirection:"row",alignItems:"center",gap:12,paddingHorizontal:18,paddingBottom:14,borderBottomWidth:1,borderBottomColor:Colors.divider}, back:{width:34,height:42,justifyContent:"center"}, heading:{fontSize:24,color:Colors.bone,fontFamily:"Fraunces_700Bold"},subheading:{fontSize:12,color:Colors.boneDim,marginTop:2},loading:{flex:1,alignItems:"center",justifyContent:"center"},
  section:{marginBottom:22},sectionHeading:{marginBottom:8},sectionTitle:{fontSize:17,color:Colors.bone,fontFamily:"Inter_700Bold"},sectionSubtitle:{fontSize:12,color:Colors.boneDim,marginTop:3},sectionBody:{backgroundColor:Colors.inkRaised,borderRadius:14,paddingHorizontal:14,borderWidth:1,borderColor:"rgba(255,255,255,0.06)"},
  accountValue:{color:Colors.bone,fontSize:13,paddingBottom:8,paddingLeft:31},row:{minHeight:58,flexDirection:"row",alignItems:"center",gap:12,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:Colors.divider},rowText:{flex:1,gap:3},rowTitle:{fontSize:14,color:Colors.bone,fontFamily:"Inter_600SemiBold"},rowDescription:{fontSize:12,color:Colors.boneDim},inlineForm:{paddingVertical:12,gap:8},inlineTitle:{fontSize:13,color:Colors.bone,fontFamily:"Inter_600SemiBold",marginTop:12,marginBottom:7},inlineInputRow:{flexDirection:"row",gap:8},input:{flex:1,minHeight:42,paddingHorizontal:12,borderRadius:9,backgroundColor:Colors.ink,color:Colors.bone},smallButton:{backgroundColor:Colors.trust,paddingHorizontal:18,justifyContent:"center",borderRadius:9},smallButtonText:{color:Colors.night,fontWeight:"700"},blockedRow:{flexDirection:"row",justifyContent:"space-between",paddingVertical:7},linkText:{color:Colors.trust,fontWeight:"700"},choiceRow:{flexDirection:"row",flexWrap:"wrap",gap:8,marginBottom:8},choiceWrap:{flexDirection:"row",flexWrap:"wrap",gap:8},choice:{borderWidth:1,borderColor:Colors.divider,paddingHorizontal:12,paddingVertical:9,borderRadius:9},choiceActive:{backgroundColor:Colors.trust,borderColor:Colors.trust},choiceText:{color:Colors.boneDim,fontSize:12},choiceTextActive:{color:Colors.night,fontWeight:"700"},
});

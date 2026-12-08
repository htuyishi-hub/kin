import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { Colors } from "@/constants/colors";

export default function ResetPasswordScreen() {
  const [ready,setReady] = useState(false);
  const [password,setPassword] = useState("");
  const [confirm,setConfirm] = useState("");
  const [saving,setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const establishRecoverySession = async () => {
      try {
        let url = Platform.OS === "web" && typeof window !== "undefined" ? window.location.href : await Linking.getInitialURL();
        if (url) {
          const hash = url.split("#")[1] ?? "";
          const params = new URLSearchParams(hash);
          const accessToken = params.get("access_token");
          const refreshToken = params.get("refresh_token");
          if (accessToken && refreshToken) {
            const { error } = await supabase.auth.setSession({access_token:accessToken,refresh_token:refreshToken});
            if (error) throw error;
          }
        }
        const { data } = await supabase.auth.getSession();
        if (active) setReady(Boolean(data.session));
      } catch {
        if (active) setReady(false);
      }
    };
    void establishRecoverySession();
    return () => { active = false; };
  }, []);

  const save = async () => {
    if (password.length < 8) { Alert.alert("Password too short","Use at least 8 characters."); return; }
    if (password !== confirm) { Alert.alert("Passwords don't match","Enter the same password in both fields."); return; }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({password});
      if (error) throw error;
      Alert.alert("Password updated","Your KINN password has been changed.",[{text:"Continue",onPress:()=>router.replace("/(tabs)/profile")}]);
    } catch (error:any) {
      Alert.alert("Couldn't update password",error?.message ?? "Request a new password reset link and try again.");
    } finally { setSaving(false); }
  };

  return <View style={styles.container}>
    <Text style={styles.brand}>KINN</Text>
    <Text style={styles.title}>Create a new password</Text>
    {!ready ? <Text style={styles.description}>This password-reset link is invalid or has expired. Return to Settings and request a new link.</Text> : <>
      <Text style={styles.description}>Choose a strong password to secure your account.</Text>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="New password" placeholderTextColor={Colors.boneDim} style={styles.input}/>
      <TextInput value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" placeholder="Confirm new password" placeholderTextColor={Colors.boneDim} style={styles.input}/>
      <TouchableOpacity disabled={saving} onPress={()=>void save()} style={styles.button}>{saving?<ActivityIndicator color={Colors.night}/>:<Text style={styles.buttonText}>Update password</Text>}</TouchableOpacity>
    </>}
    <TouchableOpacity onPress={()=>router.replace("/settings")} style={styles.back}><Text style={styles.backText}>Back to Settings</Text></TouchableOpacity>
  </View>;
}

const styles=StyleSheet.create({container:{flex:1,backgroundColor:Colors.night,justifyContent:"center",padding:24,gap:14},brand:{color:Colors.trust,fontSize:18,fontWeight:"800",letterSpacing:3},title:{color:Colors.bone,fontSize:26,fontWeight:"700"},description:{color:Colors.boneDim,fontSize:14,lineHeight:21},input:{backgroundColor:Colors.inkRaised,color:Colors.bone,borderRadius:10,padding:14,borderWidth:1,borderColor:Colors.divider},button:{backgroundColor:Colors.trust,padding:15,borderRadius:10,alignItems:"center"},buttonText:{color:Colors.night,fontWeight:"800"},back:{padding:12,alignItems:"center"},backText:{color:Colors.boneDim}});

import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Colors } from "@/constants/colors";

type PromptDefinition = { key: string; promptText: string; promptRw: string };
type PromptAnswer = { id?: string; promptKey: string; answer: string; sortOrder?: number };

export function ProfilePromptsSection({ token, apiBaseUrl, language = "en" }: { token: string | null; apiBaseUrl: string; language?: string }) {
  const [definitions, setDefinitions] = useState<PromptDefinition[]>([]);
  const [prompts, setPrompts] = useState<PromptAnswer[]>([]);
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/profile-prompts`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error("PROMPTS_LOAD_FAILED");
      const data = await response.json();
      setDefinitions(Array.isArray(data.definitions) ? data.definitions : []);
      setPrompts(Array.isArray(data.prompts) ? data.prompts.map((p: PromptAnswer) => ({ promptKey: p.promptKey, answer: p.answer })) : []);
      setError("");
    } catch {
      setError("Could not load profile prompts. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, token]);

  useEffect(() => { void load(); }, [load]);

  const updatePrompt = (index: number, patch: Partial<PromptAnswer>) => {
    setPrompts((current) => {
      const next = [...current];
      const existing = next[index] ?? { promptKey: "", answer: "" };
      next[index] = { ...existing, ...patch };
      return next;
    });
  };

  const addPrompt = () => {
    if (prompts.length >= 3) return;
    setPrompts((current) => [...current, { promptKey: "", answer: "" }]);
    setPickerIndex(prompts.length);
  };

  const save = async () => {
    if (!token || saving) return;
    const valid = prompts.filter((p) => p.promptKey && p.answer.trim());
    if (valid.length !== prompts.length) {
      setError("Choose a prompt and write an answer for each card.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/profile-prompts`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompts: valid }),
      });
      if (!response.ok) throw new Error("PROMPTS_SAVE_FAILED");
      const data = await response.json();
      setPrompts(Array.isArray(data.prompts) ? data.prompts.map((p: PromptAnswer) => ({ promptKey: p.promptKey, answer: p.answer })) : valid);
      setError("");
    } catch {
      setError("Your prompts could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const selectedKeys = new Set(prompts.map((p) => p.promptKey).filter(Boolean));
  const selectedDefinition = pickerIndex === null ? null : definitions.find((d) => d.key === prompts[pickerIndex]?.promptKey);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.title}>Profile prompts</Text>
          <Text style={styles.subtitle}>Give people something meaningful to respond to</Text>
        </View>
        <View style={styles.count}><Text style={styles.countText}>{prompts.length}/3</Text></View>
      </View>
      {loading ? <ActivityIndicator color={Colors.trust} /> : (
        <>
          {prompts.map((prompt, index) => {
            const definition = definitions.find((d) => d.key === prompt.promptKey);
            const question = definition ? (language === "rw" ? definition.promptRw : definition.promptText) : "Choose a prompt";
            return (
              <View key={index} style={styles.promptCard}>
                <TouchableOpacity style={styles.questionButton} onPress={() => setPickerIndex(index)}>
                  <Text style={styles.question}>{question}</Text>
                  <Feather name="chevron-down" size={16} color={Colors.trust} />
                </TouchableOpacity>
                <TextInput
                  value={prompt.answer}
                  onChangeText={(answer) => updatePrompt(index, { answer })}
                  placeholder="Write your answer…"
                  placeholderTextColor={Colors.boneDim}
                  maxLength={180}
                  multiline
                  style={styles.answer}
                />
                <View style={styles.promptFooter}>
                  <Text style={styles.counter}>{prompt.answer.length}/180</Text>
                  <TouchableOpacity onPress={() => setPrompts((current) => current.filter((_, i) => i !== index))}>
                    <Feather name="trash-2" size={15} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
          {prompts.length < 3 && (
            <TouchableOpacity style={styles.addButton} onPress={addPrompt}>
              <Feather name="plus" size={16} color={Colors.trust} />
              <Text style={styles.addText}>Add a prompt</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[styles.saveButton, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color={Colors.night} /> : <Text style={styles.saveText}>Save prompts</Text>}
          </TouchableOpacity>
          {!!error && <Text style={styles.error}>{error}</Text>}
        </>
      )}
      <Modal visible={pickerIndex !== null} transparent animationType="slide" onRequestClose={() => setPickerIndex(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choose a prompt</Text>
              <TouchableOpacity onPress={() => setPickerIndex(null)}><Feather name="x" size={20} color={Colors.bone} /></TouchableOpacity>
            </View>
            <ScrollView>
              {definitions.map((definition) => {
                const alreadyUsed = selectedKeys.has(definition.key) && prompts[pickerIndex ?? -1]?.promptKey !== definition.key;
                return (
                  <TouchableOpacity
                    key={definition.key}
                    disabled={alreadyUsed}
                    style={[styles.option, alreadyUsed && { opacity: 0.35 }]}
                    onPress={() => {
                      if (pickerIndex !== null) updatePrompt(pickerIndex, { promptKey: definition.key });
                      setPickerIndex(null);
                    }}
                  >
                    <Text style={styles.optionText}>{language === "rw" ? definition.promptRw : definition.promptText}</Text>
                    {selectedDefinition?.key === definition.key && <Feather name="check" size={16} color={Colors.trust} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.ink, borderRadius: 18, borderWidth: 1, borderColor: Colors.divider, padding: 16, gap: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  heading: { gap: 3, flex: 1 },
  title: { color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 15 },
  subtitle: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 11 },
  count: { borderRadius: 99, backgroundColor: Colors.inkRaised, paddingHorizontal: 10, paddingVertical: 5 },
  countText: { color: Colors.trust, fontFamily: "Inter_600SemiBold", fontSize: 11 },
  promptCard: { backgroundColor: Colors.inkRaised, borderRadius: 14, padding: 12, gap: 8 },
  questionButton: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  question: { flex: 1, color: Colors.trust, fontFamily: "Inter_600SemiBold", fontSize: 12 },
  answer: { color: Colors.bone, fontFamily: "Inter_400Regular", fontSize: 14, minHeight: 54, textAlignVertical: "top" },
  promptFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  counter: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 10 },
  addButton: { minHeight: 42, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: Colors.trustDim, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  addText: { color: Colors.trust, fontFamily: "Inter_600SemiBold", fontSize: 12 },
  saveButton: { minHeight: 44, borderRadius: 12, backgroundColor: Colors.trust, alignItems: "center", justifyContent: "center" },
  saveText: { color: Colors.night, fontFamily: "Inter_700Bold", fontSize: 13 },
  error: { color: Colors.danger, fontSize: 11 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  modalCard: { maxHeight: "75%", backgroundColor: Colors.ink, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 12 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 8 },
  modalTitle: { color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 16 },
  option: { minHeight: 52, borderBottomWidth: 1, borderBottomColor: Colors.divider, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  optionText: { flex: 1, color: Colors.bone, fontFamily: "Inter_400Regular", fontSize: 13 },
});

import React, { useState } from 'react';
import { View, TouchableOpacity, Alert, StyleSheet, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { pickImages, handlePhotoUploadFromUri, getPhotoSignedUrl } from '../services/photoUploadService';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '@workspace/i18n';
import { Colors } from '../constants/colors';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? process.env.VITE_API_URL ?? (process.env.EXPO_PUBLIC_DOMAIN ? 'https://' + process.env.EXPO_PUBLIC_DOMAIN : 'https://kin-x81d.onrender.com');
export type PhotoSlot = { id: string | null; publicUrl: string | null; storagePath: string | null; isPrimary: boolean; sortOrder: number };
type Props = { slots: PhotoSlot[]; onChange: (updated: PhotoSlot[]) => void };
const MAX_PHOTOS = 6;

function SlotImage({ slot, onUrlRefreshed }: { slot: PhotoSlot; onUrlRefreshed: (url: string) => void }) {
  const [imgUrl, setImgUrl] = useState<string | null>(slot.publicUrl);
  const refresh = async () => { if (!slot.id) return; const url = await getPhotoSignedUrl(slot.id, true); if (url) { setImgUrl(url); onUrlRefreshed(url); } };
  return imgUrl ? <Image source={{ uri: imgUrl }} style={styles.photo} contentFit="cover" cachePolicy="memory-disk" onError={refresh} /> : null;
}

export function PhotoGrid({ slots, onChange }: Props) {
  const { token } = useAuth();
  const { t } = useTranslation();
  const [loadingSlots, setLoadingSlots] = useState<number[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);
  const normalized = Array.from({ length: MAX_PHOTOS }, (_, i) => slots.find(s => s.sortOrder === i) ?? { id: null, publicUrl: null, storagePath: null, isPrimary: false, sortOrder: i });
  const occupied = normalized.filter(s => Boolean(s.id)).sort((a, b) => a.sortOrder - b.sortOrder);

  const persistOrder = async (ordered: PhotoSlot[]) => {
    if (!token || ordered.length < 2 || savingOrder) return;
    setSavingOrder(true);
    try {
      const response = await fetch(API_URL + '/api/media/photo/reorder', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ photoIds: ordered.map(s => s.id) }) });
      if (!response.ok) throw new Error('PHOTO_ORDER_FAILED');
      const updated = Array.from({ length: MAX_PHOTOS }, (_, i) => { const item = ordered[i]; return item ? { ...item, sortOrder: i, isPrimary: i === 0 } : { id: null, publicUrl: null, storagePath: null, isPrimary: false, sortOrder: i }; });
      onChange(updated);
    } catch { Alert.alert(t('profile.photoUpdateFailed')); } finally { setSavingOrder(false); }
  };
  const makePrimary = (slot: PhotoSlot) => { if (!slot.id || slot.isPrimary) return; void persistOrder([slot, ...occupied.filter(s => s.id !== slot.id)]); };
  const movePhoto = (slot: PhotoSlot, direction: -1 | 1) => { const ordered = [...occupied]; const index = ordered.findIndex(s => s.id === slot.id); const target = index + direction; if (index < 0 || target < 0 || target >= ordered.length) return; [ordered[index], ordered[target]] = [ordered[target]!, ordered[index]!]; void persistOrder(ordered); };

  const removePhoto = async (slot: PhotoSlot) => {
    if (!slot.id || !token) return;
    try {
      const response = await fetch(API_URL + '/api/media/photo/' + encodeURIComponent(slot.id), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) { const body = await response.json().catch(() => ({})); Alert.alert(body.code === 'MINIMUM_PHOTOS_REQUIRED' ? t('profile.minimumPhotos') : t('profile.photoUpdateFailed')); return; }
      const remaining = occupied.filter(s => s.id !== slot.id).map((s, i) => ({ ...s, sortOrder: i, isPrimary: i === 0 }));
      onChange(Array.from({ length: MAX_PHOTOS }, (_, i) => remaining[i] ?? { id: null, publicUrl: null, storagePath: null, isPrimary: false, sortOrder: i }));
    } catch { Alert.alert(t('profile.photoUpdateFailed')); }
  };

  const handleSlotTap = async (slot: PhotoSlot) => {
    if (slot.id) { Alert.alert(t('profile.photos'), t('profile.photoActions'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('profile.makePrimary'), onPress: () => makePrimary(slot) }, { text: t('profile.removePhoto'), style: 'destructive', onPress: () => removePhoto(slot) }]); return; }
    if (!token) return;
    const availableSlots = normalized.filter(item => !item.id).map(item => item.sortOrder);
    if (!availableSlots.length || loadingSlots.length) return;
    let selectedUris: string[];
    try {
      selectedUris = await pickImages(availableSlots.length);
    } catch (error: any) {
      Alert.alert(t('profile.photoUpdateFailed'), error?.message || 'Could not open your photo library.');
      return;
    }
    if (!selectedUris.length) return;
    const targetSlots = availableSlots.slice(0, selectedUris.length);
    setLoadingSlots(targetSlots);
    const results = await Promise.all(selectedUris.map((uri, index) =>
      handlePhotoUploadFromUri('current-user', uri, targetSlots[index])
    ));
    const next = [...normalized];
    let successCount = 0;
    results.forEach((result, index) => {
      if (result.success && result.photoId) {
        const sortOrder = targetSlots[index];
        next[sortOrder] = {
          id: result.photoId,
          publicUrl: result.signedUrl || result.publicUrl,
          storagePath: result.storagePath,
          isPrimary: occupied.length === 0 && successCount === 0,
          sortOrder,
        };
        successCount++;
      }
    });
    setLoadingSlots([]);
    if (successCount) {
      onChange(next);
      Alert.alert('Photos uploaded', successCount === 1 ? 'Your profile photo was uploaded successfully.' : `${successCount} profile photos were uploaded successfully.`);
    }
    const failedCount = results.length - successCount;
    if (failedCount) Alert.alert(t('profile.photoUpdateFailed'), `${successCount} uploaded; ${failedCount} failed. Please retry the failed photo slots.`);
  };

  return <View style={styles.grid}>{normalized.map(slot => {
    const hasPhoto = Boolean(slot.id && (slot.publicUrl || slot.storagePath));
    const position = occupied.findIndex(s => s.id === slot.id);
    return <View key={slot.sortOrder} style={styles.slotWrap}>
      <TouchableOpacity onPress={() => handleSlotTap(slot)} disabled={loadingSlots.length > 0 || savingOrder} activeOpacity={0.8} style={[styles.slot, slot.isPrimary && hasPhoto && styles.slotPrimary]}>
        {hasPhoto ? <SlotImage slot={slot} onUrlRefreshed={url => onChange(normalized.map(s => s.id === slot.id ? { ...s, publicUrl: url } : s))} /> : <View style={styles.empty}><Feather name="plus" size={22} color={Colors.boneDim} /></View>}
        {loadingSlots.includes(slot.sortOrder) && <View style={styles.loadingOverlay}><ActivityIndicator color={Colors.bone} /></View>}
        {slot.isPrimary && hasPhoto && <View style={styles.primaryBadge}><Feather name="star" size={10} color={Colors.bone} /></View>}
      </TouchableOpacity>
      {hasPhoto && <View style={styles.controls}>
        <TouchableOpacity disabled={position <= 0 || savingOrder} onPress={() => movePhoto(slot, -1)} style={styles.control}><Feather name="chevron-left" size={15} color={position <= 0 ? Colors.boneDim : Colors.bone} /></TouchableOpacity>
        <TouchableOpacity disabled={slot.isPrimary || savingOrder} onPress={() => makePrimary(slot)} style={styles.control}><Feather name="star" size={13} color={slot.isPrimary ? Colors.gold : Colors.bone} /></TouchableOpacity>
        <TouchableOpacity disabled={position < 0 || position >= occupied.length - 1 || savingOrder} onPress={() => movePhoto(slot, 1)} style={styles.control}><Feather name="chevron-right" size={15} color={position >= occupied.length - 1 ? Colors.boneDim : Colors.bone} /></TouchableOpacity>
      </View>}
    </View>;
  })}</View>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  slotWrap: { width: '31%', minWidth: 88, maxWidth: 112, gap: 4 },
  slot: { width: '100%', aspectRatio: 1, borderRadius: 13, overflow: 'hidden', borderWidth: 1.5, borderColor: Colors.divider, borderStyle: 'dashed' },
  slotPrimary: { borderColor: Colors.trust, borderStyle: 'solid', borderWidth: 2 },
  photo: { width: '100%', height: '100%' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.inkRaised },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  primaryBadge: { position: 'absolute', top: 5, left: 5, backgroundColor: Colors.trust, borderRadius: 8, width: 18, height: 18, justifyContent: 'center', alignItems: 'center' },
  controls: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  control: { minWidth: 26, minHeight: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: Colors.inkRaised },
});
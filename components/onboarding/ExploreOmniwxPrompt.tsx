import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LearnMoreModal } from '../common/LearnMoreModal';

const HANDBOOK_PROMPT_KEY = 'omniwx:explore-handbook-prompt:v1';

export function ExploreOmniwxPrompt() {
  const insets = useSafeAreaInsets();
  const [promptVisible, setPromptVisible] = useState(false);
  const [learnVisible, setLearnVisible] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(HANDBOOK_PROMPT_KEY)
      .then((value) => {
        if (active && value !== 'seen') setPromptVisible(true);
      })
      .catch(() => {
        if (active) setPromptVisible(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const dismissPrompt = () => {
    setPromptVisible(false);
    AsyncStorage.setItem(HANDBOOK_PROMPT_KEY, 'seen').catch(() => {});
  };

  const openHandbook = () => {
    dismissPrompt();
    setLearnVisible(true);
  };

  return (
    <>
      <Modal visible={promptVisible} transparent animationType="fade" onRequestClose={dismissPrompt}>
        <View style={styles.backdrop}>
          <View style={[styles.card, { marginTop: Math.max(insets.top + 70, 110) }]}>
            <Text style={styles.eyebrow}>WELCOME TO OMNIWX</Text>
            <Text style={styles.title}>Want a quick tour?</Text>
            <Text style={styles.body}>
              Explore OMNIwx is a searchable handbook for every weather workspace, including what each view can and cannot tell you.
            </Text>
            <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={openHandbook}>
              <Text style={styles.primaryText}>Explore OMNIwx</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={dismissPrompt}>
              <Text style={styles.secondaryText}>Not now</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <LearnMoreModal visible={learnVisible} onClose={() => setLearnVisible(false)} initialTopicId="omniwx-tutorial" />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, paddingHorizontal: 22, backgroundColor: 'rgba(1, 5, 16, 0.7)' },
  card: { borderRadius: 24, padding: 20, backgroundColor: 'rgba(10, 19, 35, 0.985)', borderWidth: 1, borderColor: 'rgba(141, 215, 255, 0.3)', shadowColor: '#000', shadowOpacity: 0.42, shadowRadius: 28, shadowOffset: { width: 0, height: 12 }, elevation: 20 },
  eyebrow: { color: '#8dd7ff', fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: 'white', fontSize: 25, fontWeight: '900', marginTop: 6 },
  body: { color: 'rgba(232,242,255,0.75)', fontSize: 14, lineHeight: 21, marginTop: 8 },
  primaryButton: { alignItems: 'center', marginTop: 18, paddingVertical: 13, borderRadius: 14, backgroundColor: '#8dd7ff' },
  primaryText: { color: '#04101c', fontSize: 14, fontWeight: '900' },
  secondaryButton: { alignItems: 'center', marginTop: 8, paddingVertical: 11, borderRadius: 14 },
  secondaryText: { color: 'rgba(255,255,255,0.74)', fontSize: 13, fontWeight: '800' },
});

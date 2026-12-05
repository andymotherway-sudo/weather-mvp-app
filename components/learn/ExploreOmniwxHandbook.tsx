import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { EXPLORE_OMNIWX_CHAPTERS, type ExploreOmniwxChapter } from '../../app/lib/learn/tutorial';
import type { LearnTopic } from '../../app/lib/learn/topics';

type RelatedTopic = Pick<LearnTopic, 'id' | 'title'>;

export function ExploreOmniwxHandbook({
  topics,
  onOpenTopic,
  onNavigate,
}: {
  topics: readonly RelatedTopic[];
  onOpenTopic: (topicId: string) => void;
  onNavigate: (pathname: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>('getting-started');
  const topicById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const normalizedQuery = query.trim().toLowerCase();
  const chapters = useMemo(
    () =>
      EXPLORE_OMNIWX_CHAPTERS.filter((chapter) => {
        if (!normalizedQuery) return true;
        return [chapter.title, chapter.summary, chapter.access, chapter.limitation, ...chapter.capabilities]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery);
      }),
    [normalizedQuery],
  );

  return (
    <View>
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="compass-outline" size={22} color="#8dd7ff" />
        </View>
        <View style={styles.heroCopy}>
          <Text style={styles.eyebrow}>OMNI wxLearn</Text>
          <Text style={styles.title}>Explore OMNIwx</Text>
          <Text style={styles.summary}>Your product handbook for finding the right weather workspace and reading it well.</Text>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={18} color="rgba(191,219,254,0.72)" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search the handbook"
          placeholderTextColor="rgba(255,255,255,0.42)"
          autoCorrect={false}
          autoCapitalize="none"
          style={styles.search}
        />
        {query ? (
          <Pressable accessibilityLabel="Clear handbook search" hitSlop={10} onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.52)" />
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.count}>{chapters.length} chapter{chapters.length === 1 ? '' : 's'}</Text>

      {chapters.map((chapter) => {
        const expanded = expandedId === chapter.id;
        const related = chapter.relatedTopicIds
          .map((topicId) => topicById.get(topicId))
          .filter((topic): topic is RelatedTopic => Boolean(topic));

        return (
          <View key={chapter.id} style={[styles.chapter, expanded && styles.chapterExpanded]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setExpandedId((current) => (current === chapter.id ? null : chapter.id))}
              style={styles.chapterHeader}
            >
              <View style={styles.chapterIcon}>
                <Ionicons name={chapter.icon} size={20} color="#9bdcff" />
              </View>
              <View style={styles.chapterHeading}>
                <Text style={styles.chapterTitle}>{chapter.title}</Text>
                <Text style={styles.chapterSummary}>{chapter.summary}</Text>
              </View>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="rgba(255,255,255,0.7)" />
            </Pressable>

            {expanded ? (
              <ChapterDetails chapter={chapter} related={related} onOpenTopic={onOpenTopic} onNavigate={onNavigate} />
            ) : null}
          </View>
        );
      })}

      {!chapters.length ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No handbook chapters match</Text>
          <Text style={styles.emptyText}>Try a product area such as radar, airport, widgets, or clouds.</Text>
        </View>
      ) : null}
    </View>
  );
}

function ChapterDetails({
  chapter,
  related,
  onOpenTopic,
  onNavigate,
}: {
  chapter: ExploreOmniwxChapter;
  related: readonly RelatedTopic[];
  onOpenTopic: (topicId: string) => void;
  onNavigate: (pathname: string) => void;
}) {
  return (
    <View style={styles.details}>
      <Text style={styles.detailLabel}>What you can do</Text>
      {chapter.capabilities.map((capability) => (
        <View key={capability} style={styles.bulletRow}>
          <Ionicons name="checkmark-circle" size={15} color="#66d7b0" />
          <Text style={styles.bulletText}>{capability}</Text>
        </View>
      ))}

      <View style={styles.accessCard}>
        <Ionicons name="navigate-outline" size={16} color="#8dd7ff" />
        <Text style={styles.accessText}>{chapter.access}</Text>
      </View>

      <View style={styles.limitCard}>
        <Text style={styles.limitLabel}>Read it well</Text>
        <Text style={styles.limitText}>{chapter.limitation}</Text>
      </View>

      {chapter.route ? (
        <Pressable style={styles.routeButton} onPress={() => onNavigate(chapter.route!.pathname)}>
          <Text style={styles.routeText}>{chapter.route.label}</Text>
          <Ionicons name="arrow-forward" size={16} color="#04101c" />
        </Pressable>
      ) : null}

      {related.length ? (
        <View style={styles.relatedBlock}>
          <Text style={styles.detailLabel}>Related wxLearn</Text>
          <View style={styles.relatedWrap}>
            {related.map((topic) => (
              <Pressable key={topic.id} style={styles.relatedChip} onPress={() => onOpenTopic(topic.id)}>
                <Text style={styles.relatedText} numberOfLines={1}>{topic.title}</Text>
                <Ionicons name="arrow-forward" size={13} color="#9bdcff" />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: 12, padding: 15, borderRadius: 20, backgroundColor: 'rgba(65, 138, 196, 0.16)', borderWidth: 1, borderColor: 'rgba(137, 210, 255, 0.24)', marginBottom: 12 },
  heroIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(86, 191, 255, 0.16)', alignItems: 'center', justifyContent: 'center' },
  heroCopy: { flex: 1 }, eyebrow: { color: '#8dd7ff', fontSize: 10, fontWeight: '900', letterSpacing: 1.1, textTransform: 'uppercase' },
  title: { color: 'white', fontSize: 24, fontWeight: '900', marginTop: 2 }, summary: { color: 'rgba(232,242,255,0.75)', fontSize: 13, lineHeight: 19, marginTop: 4 },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 15, paddingHorizontal: 13, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.11)' },
  search: { flex: 1, minHeight: 46, color: 'white', fontSize: 15 }, count: { color: 'rgba(255,255,255,0.48)', fontWeight: '800', fontSize: 11, marginTop: 10, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.7 },
  chapter: { borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.045)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', marginBottom: 9, overflow: 'hidden' }, chapterExpanded: { borderColor: 'rgba(120, 202, 255, 0.34)', backgroundColor: 'rgba(42, 85, 126, 0.16)' },
  chapterHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }, chapterIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(107, 197, 255, 0.13)' }, chapterHeading: { flex: 1 }, chapterTitle: { color: 'white', fontWeight: '900', fontSize: 16 }, chapterSummary: { color: 'rgba(230,240,255,0.64)', lineHeight: 17, fontSize: 12, marginTop: 3 },
  details: { paddingHorizontal: 13, paddingBottom: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' }, detailLabel: { color: 'rgba(255,255,255,0.58)', fontWeight: '900', fontSize: 10, letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 13, marginBottom: 7 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 7 }, bulletText: { flex: 1, color: 'rgba(245,249,255,0.88)', fontSize: 13, lineHeight: 18 },
  accessCard: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: 'rgba(83, 160, 221, 0.13)', borderRadius: 12, padding: 10, marginTop: 5 }, accessText: { flex: 1, color: '#c4e8ff', lineHeight: 18, fontSize: 12, fontWeight: '700' },
  limitCard: { backgroundColor: 'rgba(255, 201, 100, 0.09)', borderRadius: 12, padding: 10, marginTop: 9, borderWidth: 1, borderColor: 'rgba(255, 210, 125, 0.16)' }, limitLabel: { color: '#ffd36b', textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 10, fontWeight: '900', marginBottom: 3 }, limitText: { color: 'rgba(255,246,220,0.86)', fontSize: 12, lineHeight: 18 },
  routeButton: { marginTop: 10, alignSelf: 'flex-start', flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#8dd7ff', paddingVertical: 9, paddingHorizontal: 12, borderRadius: 999 }, routeText: { color: '#04101c', fontWeight: '900', fontSize: 12 },
  relatedBlock: { marginTop: 3 }, relatedWrap: { gap: 7 }, relatedChip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)' }, relatedText: { flex: 1, color: '#a7ddff', fontSize: 12, fontWeight: '800' },
  empty: { padding: 18, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' }, emptyTitle: { color: 'white', fontWeight: '900', fontSize: 15 }, emptyText: { color: 'rgba(255,255,255,0.64)', marginTop: 5, lineHeight: 18, fontSize: 13 },
});

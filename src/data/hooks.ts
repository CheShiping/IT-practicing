import { useEffect, useState } from "react";
import {
  loadChapter,
  loadManifest,
  loadSichuanUnits,
  loadTopic,
  loadTopicIndex,
  loadUnits,
} from "./loader";
import type { Chapter, Manifest, Topic, TopicIndex, Unit } from "./types";

/** 是否已完成水合：本地存储数据只在客户端水合后渲染，避免 SSR 不一致 */
export function useHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}

export function useManifest() {
  const [data, setData] = useState<Manifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadManifest()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, []);
  return { manifest: data, error };
}

export function useUnits() {
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadUnits()
      .then((d) => alive && setUnits(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, []);
  return { units, error };
}

export function useSichuanUnits() {
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadSichuanUnits()
      .then((d) => alive && setUnits(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, []);
  return { units, error };
}

export function useChapter(id: string | undefined) {
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setChapter(null);
    loadChapter(id)
      .then((d) => alive && setChapter(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [id]);
  return { chapter, error };
}

export function useTopicIndex() {
  const [data, setData] = useState<TopicIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadTopicIndex()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, []);
  return { index: data, error };
}

export function useTopic(id: string | undefined) {
  const [topic, setTopic] = useState<Topic | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setTopic(null);
    loadTopic(id)
      .then((d) => alive && setTopic(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [id]);
  return { topic, error };
}

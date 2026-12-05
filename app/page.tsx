'use client';

import { useCallback, useEffect, useState } from "react";
import { ThreeColumnLayout } from "@/components/Layout/ThreeColumnLayout";
import { DiaryList, SidebarTab } from "@/components/DiaryList";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { MarkdownPreview } from "@/components/MarkdownPreview";
import { ArchiveEditor } from "@/components/ArchiveEditor";
import { ArchivePreview } from "@/components/ArchivePreview";
import { InterviewEditor } from "@/components/InterviewEditor";
import { OverviewPane } from "@/components/interview/OverviewPane";
import { ArchiveProvider } from "@/contexts/ArchiveContext";
import { InterviewProvider } from "@/contexts/InterviewContext";
import { TodoProvider } from "@/contexts/TodoContext";
import { TodoEditor } from "@/components/TodoEditor";
import { BacklogPane } from "@/components/todo/BacklogPane";
import { NoteDrawer } from "@/components/todo/NoteDrawer";
import type { PrepView } from "@/components/DiaryList";
import { KnowledgeProvider } from "@/contexts/KnowledgeContext";
import { KnowledgeMiddle, KnowledgeRight } from "@/components/knowledge/KnowledgePanes";

const SIDEBAR_COLLAPSED_KEY = 'diary-sidebar-collapsed';
const ACTIVE_TAB_KEY = 'sidebar-active-tab';
const PREP_VIEW_KEY = 'prep-view';

export default function Home() {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('diary');
  // The tab that used to be interview prep is a to-do list now; LeetCode
  // practice is what remains of the old page, one switch away.
  const [prepView, setPrepView] = useState<PrepView>('todo');

  useEffect(() => {
    const storedCollapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (storedCollapsed !== null) {
      setCollapsed(storedCollapsed === 'true');
    } else if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setCollapsed(true);
    }
    const storedTab = localStorage.getItem(ACTIVE_TAB_KEY);
    if (
      storedTab === 'diary' ||
      storedTab === 'archive' ||
      storedTab === 'interview' ||
      storedTab === 'knowledge'
    ) {
      setActiveTab(storedTab);
    }
    if (localStorage.getItem(PREP_VIEW_KEY) === 'leetcode') setPrepView('leetcode');
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      return next;
    });
  }, []);

  const handleTabChange = useCallback((tab: SidebarTab) => {
    setActiveTab(tab);
    localStorage.setItem(ACTIVE_TAB_KEY, tab);
  }, []);

  const handlePrepViewChange = useCallback((view: PrepView) => {
    setPrepView(view);
    localStorage.setItem(PREP_VIEW_KEY, view);
  }, []);

  let middle: React.ReactNode;
  let right: React.ReactNode | undefined;
  if (activeTab === 'diary') {
    middle = <MarkdownEditor />;
    right = <MarkdownPreview />;
  } else if (activeTab === 'archive') {
    middle = <ArchiveEditor />;
    right = <ArchivePreview />;
  } else if (activeTab === 'knowledge') {
    middle = <KnowledgeMiddle />;
    right = <KnowledgeRight />;
  } else {
    middle = prepView === 'todo' ? <TodoEditor /> : <InterviewEditor />;
    right = prepView === 'todo' ? <BacklogPane /> : <OverviewPane />;
  }

  return (
    <ArchiveProvider>
      <InterviewProvider>
        <TodoProvider active={activeTab === 'interview' && prepView === 'todo'}>
         <KnowledgeProvider active={activeTab === 'knowledge'}>
          <ThreeColumnLayout
            left={
              <DiaryList
                collapsed={collapsed}
                onToggleCollapsed={toggleCollapsed}
                activeTab={activeTab}
                onTabChange={handleTabChange}
                prepView={prepView}
                onPrepViewChange={handlePrepViewChange}
              />
            }
            middle={middle}
            right={right}
            leftCollapsed={collapsed}
            onToggleLeft={toggleCollapsed}
            splitKey={activeTab === 'knowledge' ? 'knowledge-split' : undefined}
            defaultSplit={0.68}
          />
          <NoteDrawer />
         </KnowledgeProvider>
        </TodoProvider>
      </InterviewProvider>
    </ArchiveProvider>
  );
}

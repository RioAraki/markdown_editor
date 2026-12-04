'use client';

import React, { useState } from 'react';
import { useDiaryContext } from '@/contexts/DiaryContext';
import { getTodayDate } from '@/lib/dateUtils';
import { Button } from './ui/Button';
import { LoadingSpinner } from './ui/LoadingSpinner';
import { Plus, BookOpen, ChevronLeft, ChevronRight, Archive, ListTodo, Network } from 'lucide-react';
import { KnowledgeList } from './knowledge/KnowledgeList';
import { Calendar } from './Calendar';
import { ArchiveList } from './ArchiveList';
import { InterviewList } from './InterviewList';
import { TodoList } from './TodoList';

// 'interview' is the to-do tab. The key predates the to-do list and stays,
// so the tab a browser remembered keeps working.
export type SidebarTab = 'diary' | 'archive' | 'interview' | 'knowledge';
export type PrepView = 'todo' | 'leetcode';

interface DiaryListProps {
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  activeTab?: SidebarTab;
  onTabChange?: (tab: SidebarTab) => void;
  prepView?: PrepView;
  onPrepViewChange?: (view: PrepView) => void;
}

export function DiaryList({
  collapsed = false,
  onToggleCollapsed,
  activeTab = 'diary',
  onTabChange,
  prepView = 'todo',
  onPrepViewChange,
}: DiaryListProps = {}) {
  const {
    diaries,
    selectedDate,
    isLoading,
    selectDiary,
    createNewDiary,
  } = useDiaryContext();

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [newDate, setNewDate] = useState(getTodayDate());

  const handleCreateNew = async () => {
    if (showDatePicker) {
      await createNewDiary(newDate);
      setShowDatePicker(false);
      setNewDate(getTodayDate());
    } else {
      setShowDatePicker(true);
    }
  };

  // Only blank the sidebar while there is genuinely nothing to show. `isLoading`
  // from the context also covers loading a single day's content, and tearing the
  // sidebar down for that would unmount the Calendar — remounting it resets the
  // month the user is browsing back to today. Same guard as SteamList.
  if (isLoading && diaries.length === 0) {
    return (
      <div className="p-4 h-full flex items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  // Collapsed view: vertical strip with all 3 mode icons clickable + expand button.
  // Lets users switch modes without expanding (mode switching is one of the two
  // main reasons the sidebar exists).
  if (collapsed) {
    return (
      <div className="flex flex-col h-full bg-white border-r border-gray-200">
        <button
          onClick={onToggleCollapsed}
          className="flex items-center justify-center py-3 border-b border-gray-200 text-blue-600 hover:bg-blue-50 transition-colors"
          title="Expand sidebar"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <CollapsedTab
          icon={<BookOpen className="w-5 h-5" />}
          label="Diary"
          active={activeTab === 'diary'}
          activeColor="text-blue-700 bg-blue-50 border-l-blue-600"
          onClick={() => onTabChange?.('diary')}
        />
        <CollapsedTab
          icon={<Archive className="w-5 h-5" />}
          label="Archive"
          active={activeTab === 'archive'}
          activeColor="text-amber-700 bg-amber-50 border-l-amber-600"
          onClick={() => onTabChange?.('archive')}
        />
        <CollapsedTab
          icon={<ListTodo className="w-5 h-5" />}
          label="To-do"
          active={activeTab === 'interview'}
          activeColor="text-indigo-700 bg-indigo-50 border-l-indigo-600"
          onClick={() => onTabChange?.('interview')}
        />
        <CollapsedTab
          icon={<Network className="w-5 h-5" />}
          label="Knowledge"
          active={activeTab === 'knowledge'}
          activeColor="text-teal-700 bg-teal-50 border-l-teal-600"
          onClick={() => onTabChange?.('knowledge')}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white border-r border-gray-200 relative">
      {/* Header */}
      <div className="border-b border-gray-200 bg-gradient-to-r from-blue-50 to-indigo-50">
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="flex-1">
            <h2 className="text-lg font-semibold text-blue-900 flex items-center">
              {activeTab === 'diary' && (
                <>
                  <BookOpen className="w-5 h-5 mr-2 text-blue-600" />
                  Diary Entries
                </>
              )}
              {activeTab === 'archive' && (
                <>
                  <Archive className="w-5 h-5 mr-2 text-amber-600" />
                  Archive Zone
                </>
              )}
              {activeTab === 'interview' && (
                <>
                  <ListTodo className="w-5 h-5 mr-2 text-indigo-600" />
                  To-do
                </>
              )}
              {activeTab === 'knowledge' && (
                <>
                  <Network className="w-5 h-5 mr-2 text-teal-600" />
                  Knowledge
                </>
              )}
            </h2>
            <p className="text-sm text-blue-600 mt-1">
              {activeTab === 'diary' &&
                `${diaries.length} ${diaries.length === 1 ? 'entry' : 'entries'}`}
              {activeTab === 'archive' && 'Saved drafts'}
              {activeTab === 'interview' && 'Daily list · long-term list'}
              {activeTab === 'knowledge' && 'What you learned with Claude'}
            </p>
          </div>
          <button
            onClick={onToggleCollapsed}
            className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-md transition-colors flex-shrink-0"
            title="Collapse sidebar"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Tab buttons — icon over label so four modes fit the sidebar width */}
        <div className="flex border-t border-blue-100">
          <TabButton
            icon={<BookOpen className="w-4 h-4" />}
            label="Diary"
            active={activeTab === 'diary'}
            activeColor="text-blue-700 bg-white border-blue-600"
            onClick={() => onTabChange?.('diary')}
          />
          <TabButton
            icon={<Archive className="w-4 h-4" />}
            label="Archive"
            active={activeTab === 'archive'}
            activeColor="text-amber-700 bg-white border-amber-600"
            onClick={() => onTabChange?.('archive')}
          />
          <TabButton
            icon={<ListTodo className="w-4 h-4" />}
            label="To-do"
            active={activeTab === 'interview'}
            activeColor="text-indigo-700 bg-white border-indigo-600"
            onClick={() => onTabChange?.('interview')}
          />
          <TabButton
            icon={<Network className="w-4 h-4" />}
            label="Knowledge"
            active={activeTab === 'knowledge'}
            activeColor="text-teal-700 bg-white border-teal-600"
            onClick={() => onTabChange?.('knowledge')}
          />
        </div>
      </div>

      {/* New Entry Button (only for diary tab) */}
      {activeTab === 'diary' && (
        <div className="p-4 border-b border-gray-200">
          {showDatePicker ? (
            <div className="space-y-2">
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              <div className="flex gap-2">
                <Button
                  onClick={handleCreateNew}
                  size="sm"
                  className="flex-1"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Create
                </Button>
                <Button
                  onClick={() => setShowDatePicker(false)}
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              onClick={handleCreateNew}
              className="w-full"
            >
              <Plus className="w-4 h-4 mr-2" />
              New Entry
            </Button>
          )}
        </div>
      )}

      {/* Content area */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'diary' && (
          diaries.length === 0 ? (
            <div className="p-4 text-center text-gray-500">
              <BookOpen className="w-12 h-12 mx-auto mb-2 text-gray-400" />
              <p>No diary entries yet</p>
            </div>
          ) : (
            <Calendar
              markedDates={diaries.map(d => d.date)}
              selectedDate={selectedDate}
              onSelectDate={selectDiary}
            />
          )
        )}
        {activeTab === 'archive' && <ArchiveList />}
        {activeTab === 'knowledge' && <KnowledgeList />}
        {activeTab === 'interview' && (
          <div className="flex h-full flex-col">
            <div className="flex border-b border-stone-200 bg-stone-50 p-1.5 text-xs">
              {([['todo', 'To-do'], ['leetcode', '刷题']] as const).map(([view, label]) => (
                <button
                  key={view}
                  onClick={() => onPrepViewChange?.(view)}
                  aria-pressed={prepView === view}
                  className={`flex-1 rounded px-2 py-1 font-medium transition-colors ${
                    prepView === view ? 'bg-white text-indigo-700 shadow-sm' : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1">{prepView === 'todo' ? <TodoList /> : <InterviewList />}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function TabButton({
  icon,
  label,
  active,
  activeColor,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  activeColor: string; // e.g. "text-blue-700 bg-white border-blue-600"
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-pressed={active}
      className={`flex-1 min-w-0 px-1 py-1.5 flex flex-col items-center gap-0.5 border-b-2 text-[11px] font-medium transition-colors ${
        active
          ? activeColor
          : 'text-blue-600 hover:bg-blue-50 border-transparent'
      }`}
    >
      {icon}
      <span className="truncate w-full text-center">{label}</span>
    </button>
  );
}

function CollapsedTab({
  icon,
  label,
  active,
  activeColor,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  activeColor: string; // e.g. "text-blue-700 bg-blue-50 border-l-blue-600"
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`flex items-center justify-center py-4 border-l-2 transition-colors ${
        active
          ? activeColor
          : 'text-gray-500 hover:bg-gray-50 border-l-transparent'
      }`}
    >
      {icon}
    </button>
  );
}

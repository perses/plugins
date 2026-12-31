// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { Alert, Box, Button, CircularProgress, Fab, Paper, SvgIcon, TextField, Tooltip, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';

// ChatBot is mounted twice when the overlay is enabled: once globally (App shell) and once if a
// user selects it from the /explore sidebar (it's still a regular Explore-kind plugin there). This
// window flag lets whichever instance mounts first claim the interactive UI; the other renders a
// short pointer instead of a second, independently-stateful floating panel.
declare global {
  interface Window {
    __PERSES_CHATBOT_PRIMARY_MOUNTED__?: boolean;
  }
}

function useIsPrimaryInstance(): boolean {
  const [isPrimary, setIsPrimary] = useState(false);

  // Claiming the flag as a side effect (not in the useState initializer) so it survives
  // React StrictMode's mount->cleanup->mount dev-mode double-invocation correctly.
  useEffect(() => {
    if (typeof window === 'undefined' || window.__PERSES_CHATBOT_PRIMARY_MOUNTED__) {
      setIsPrimary(false);
      return;
    }
    window.__PERSES_CHATBOT_PRIMARY_MOUNTED__ = true;
    setIsPrimary(true);
    return () => {
      window.__PERSES_CHATBOT_PRIMARY_MOUNTED__ = false;
    };
  }, []);

  return isPrimary;
}


export function useBot() {
  // This is a placeholder for the actual implementation of the bot's state management.
  // In a real implementation, this would likely involve more complex logic and possibly context or a state management library.
  const [isOpen, setIsOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<{ id: string; role: 'user' | 'assistant' | 'error'; content: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  const toggleBot = () => {
    setIsOpen((prev) => !prev);
  };

  const closeBot = () => {
    setIsOpen(false);
  };

  const sendQuestionToBot = async (question: string): Promise<void> => {
    setError(null);
    setIsSending(true);

    try {
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', content: question }]);

      // Placeholder response until API wiring is added.
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Bot endpoint is not connected yet. This is a placeholder response.',
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send question');
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'error',
          content: 'Failed to get a response from the bot.',
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return {
    isOpen,
    isSending,
    messages,
    error,
    toggleBot,
    closeBot,
    sendQuestionToBot,
  };
}

function BotIcon(): ReactElement {
  return (
    <SvgIcon viewBox="0 0 24 24">
      <path d="M9 11a1 1 0 1 0 0 2a1 1 0 0 0 0-2zm6 0a1 1 0 1 0 0 2a1 1 0 0 0 0-2z" />
      <path d="M11 2h2v2h-2zM7 6h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-1v2h-2v-2h-4v2H8v-2H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zm0 2a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H7z" />
    </SvgIcon>
  );
}

function getMessageColor(role: 'user' | 'assistant' | 'error'): 'error.main' | 'text.black' | 'text.secondary' {
  if (role === 'error') {
    return 'error.main';
  }
  if (role === 'assistant') {
    return 'text.black';
  }
  return 'text.secondary';
}

export function ChatBot(): ReactElement {
  const isPrimary = useIsPrimaryInstance();
  const { isOpen, toggleBot, closeBot, sendQuestionToBot, isSending, messages, error } = useBot();
  const [question, setQuestion] = useState<string>('');

  if (!isPrimary) {
    return (
      <Alert severity="info" sx={{ m: 2 }}>
        Perses ChatBot is available as a floating assistant on every page — look for the chat button in the
        bottom-right corner.
      </Alert>
    );
  }

  const submitQuestion = async (): Promise<void> => {
    if (!question.trim()) {
      return;
    }
    await sendQuestionToBot(question.trim());
    setQuestion('');
  };

  return (
    <>
      {isOpen && (
        <Paper
          elevation={8}
          sx={{
            position: 'fixed',
            right: 24,
            bottom: 92,
            width: { xs: 'calc(100vw - 32px)', sm: 620 },
            maxWidth: { xs: 'calc(100vw - 32px)', sm: 620 },
            p: 2,
            zIndex: (theme) => theme.zIndex.snackbar + 1,
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
            <Typography variant="subtitle1">Assistant</Typography>
            <Button size="small" onClick={closeBot}>
              Close
            </Button>
          </Box>

          <Box
            sx={{
              minHeight: 220,
              maxHeight: 560,
              overflowY: 'auto',
              border: (theme) => `1px solid ${theme.palette.divider}`,
              borderRadius: 1,
              p: 1,
              mb: 1.5,
            }}
          >
            {messages.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                Welcome to the Perses GenAI Bot!
              </Typography>
            )}

            {messages.map((message) => (
              <Typography
                key={message.id}
                variant="body2"
                sx={{
                  mb: 0.75,
                  color: getMessageColor(message.role),
                }}
              >
                <strong>{message.role === 'user' ? 'You' : 'Bot'}:</strong> {message.content}
              </Typography>
            ))}
          </Box>

          {error && (
            <Typography variant="caption" color="error" sx={{ display: 'block', mb: 1 }}>
              {error}
            </Typography>
          )}

          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Ask a question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitQuestion();
                }
              }}
            />
            <Button
              variant="contained"
              onClick={() => void submitQuestion()}
              disabled={isSending || question.trim().length === 0}
            >
              Send
            </Button>
            {isSending && <CircularProgress size={18} />}
          </Box>
        </Paper>
      )}

      <Tooltip title={isOpen ? 'Hide assistant' : 'Open assistant'} placement="left">
        <Fab
          aria-label={isOpen ? 'Hide assistant' : 'Open assistant'}
          color="primary"
          size="large"
          onClick={toggleBot}
          sx={{
            position: 'fixed',
            right: 24,
            bottom: 24,
            zIndex: (theme) => theme.zIndex.snackbar + 1,
          }}
        >
          <BotIcon />
        </Fab>
      </Tooltip>
    </>
  );
}

export default ChatBot;

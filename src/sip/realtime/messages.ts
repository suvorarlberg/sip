import { SipMeme, SipDirectMessage, DirectMessagePriority } from '../types';
import { AppSettings } from '../../types';
import { SipRealtimeMessage } from './shared';
import { RealtimeMotions } from './motions';

/** Nachrichten an alle und Memes. */
export abstract class RealtimeMessages extends RealtimeMotions {
  public async saveDirectMessageDraft(
    data: {
      id?: string;
      title: string;
      content: string;
      author: string;
      createdBy?: string;
      priority: DirectMessagePriority;
    },
    settings?: AppSettings,
  ): Promise<SipDirectMessage> {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const existingList = this.currentSession.directMessages || [];

    let savedMsg: SipDirectMessage;
    let nextList: SipDirectMessage[];

    if (data.id && existingList.some((m) => m.id === data.id)) {
      const prev = existingList.find((m) => m.id === data.id)!;
      savedMsg = {
        ...prev,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: prev.createdBy || data.createdBy || data.author,
        priority: data.priority,
        status: 'draft',
        updatedAt: ts,
      };
      nextList = existingList.map((m) => (m.id === data.id ? savedMsg : m));
    } else {
      savedMsg = {
        id: `dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: data.createdBy || data.author,
        priority: data.priority,
        status: 'draft',
        createdAt: ts,
        updatedAt: ts,
        publishedAt: null,
      };
      nextList = [savedMsg, ...existingList];
    }

    this.logActivity({
      action: 'DIRECT_MESSAGE_DRAFTED',
      performedBy: data.author,
      details: `Direktnachricht als Entwurf gespeichert: „${savedMsg.title}“`,
    });

    this.currentSession = {
      ...this.currentSession,
      directMessages: nextList,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_UPDATED',
        directMessages: nextList,
        activeDirectMessage: this.currentSession.activeDirectMessage || null,
        updatedAt: ts,
      },
      settings,
    );

    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
    return savedMsg;
  }

  public async publishDirectMessage(
    data: {
      id?: string;
      title: string;
      content: string;
      author: string;
      createdBy?: string;
      publishedBy?: string;
      priority: DirectMessagePriority;
    },
    settings?: AppSettings,
  ): Promise<SipDirectMessage> {
    // Mitglieder und Gäste mit diesem Recht senden über den Server
    if (this.access !== 'leader') {
      await this.sendParticipantAction({
        type: 'broadcast',
        title: data.title,
        content: data.content,
        priority: data.priority,
      });
      const sent = this.currentSession.activeDirectMessage;
      return sent ?? ({ ...data, id: '', status: 'published' } as unknown as SipDirectMessage);
    }
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const existingList = this.currentSession.directMessages || [];

    let publishedMsg: SipDirectMessage;
    let nextList: SipDirectMessage[];

    if (data.id && existingList.some((m) => m.id === data.id)) {
      const prev = existingList.find((m) => m.id === data.id)!;
      publishedMsg = {
        ...prev,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: prev.createdBy || data.createdBy || data.author,
        publishedBy: data.publishedBy || data.createdBy || data.author,
        priority: data.priority,
        status: 'published',
        updatedAt: ts,
        publishedAt: ts,
      };
      nextList = existingList.map((m) => (m.id === data.id ? publishedMsg : m));
    } else {
      publishedMsg = {
        id: `dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: data.createdBy || data.author,
        publishedBy: data.publishedBy || data.createdBy || data.author,
        priority: data.priority,
        status: 'published',
        createdAt: ts,
        updatedAt: ts,
        publishedAt: ts,
      };
      nextList = [publishedMsg, ...existingList];
    }

    // Dem erstellenden/veröffentlichenden User soll das Overlay-Fenster NICHT angezeigt werden:
    // Markiere die Nachricht vorab lokal als geschlossen, bevor this.notify() aufgerufen wird.
    try {
      const raw = localStorage.getItem('sip_dismissed_direct_messages_v1');
      const set = new Set<string>(raw ? JSON.parse(raw) : []);
      set.add(`${publishedMsg.id}_${publishedMsg.publishedAt || publishedMsg.updatedAt}`);
      localStorage.setItem(
        'sip_dismissed_direct_messages_v1',
        JSON.stringify(Array.from(set).slice(-50)),
      );
    } catch {
      // Gespeicherte Daten sind unlesbar: ohne sie weiterarbeiten.
    }

    this.logActivity({
      action: 'DIRECT_MESSAGE_SENT',
      performedBy: data.author,
      details: `Direktnachricht an alle Geräte gesendet: „${publishedMsg.title}“`,
    });

    this.currentSession = {
      ...this.currentSession,
      directMessages: nextList,
      activeDirectMessage: publishedMsg,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_PUBLISHED',
        message: publishedMsg,
        directMessages: nextList,
        updatedAt: ts,
      },
      settings,
    );

    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
    return publishedMsg;
  }

  public async publishExistingDirectMessage(
    messageId: string,
    author: string,
    settings?: AppSettings,
    publishedBy?: string,
  ): Promise<SipDirectMessage | null> {
    const existing = (this.currentSession.directMessages || []).find((m) => m.id === messageId);
    if (!existing) return null;
    return this.publishDirectMessage(
      {
        id: existing.id,
        title: existing.title,
        content: existing.content,
        author: author || existing.author,
        createdBy: existing.createdBy || existing.author,
        publishedBy: publishedBy || author || existing.author,
        priority: existing.priority,
      },
      settings,
    );
  }

  public async deleteDirectMessage(messageId: string, settings?: AppSettings): Promise<void> {
    if (this.access !== 'leader') {
      return this.sendParticipantAction({ type: 'deleteBroadcast', messageId });
    }
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const nextList = (this.currentSession.directMessages || []).filter((m) => m.id !== messageId);
    const nextActive =
      this.currentSession.activeDirectMessage?.id === messageId
        ? null
        : this.currentSession.activeDirectMessage || null;

    this.currentSession = {
      ...this.currentSession,
      directMessages: nextList,
      activeDirectMessage: nextActive,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_UPDATED',
        directMessages: nextList,
        activeDirectMessage: nextActive,
        updatedAt: ts,
      },
      settings,
    );

    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async clearActiveDirectMessage(settings?: AppSettings): Promise<void> {
    if (this.access !== 'leader') {
      return this.sendParticipantAction({ type: 'clearBroadcast' });
    }
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    this.currentSession = {
      ...this.currentSession,
      activeDirectMessage: null,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_UPDATED',
        directMessages: this.currentSession.directMessages || [],
        activeDirectMessage: null,
        updatedAt: ts,
      },
      settings,
    );

    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async deleteMeme(memeId: string, settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      memes: this.currentSession.memes.filter((m) => m.id !== memeId),
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async addMeme(
    memeData: { author: string; imageUrl: string; caption: string },
    settings?: AppSettings,
  ) {
    if (this.access !== 'leader') {
      const { imageUrl, caption } = memeData;
      return this.sendParticipantAction({ type: 'meme', imageUrl, caption });
    }
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const newMeme: SipMeme = {
      id: `meme_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      author: memeData.author,
      imageUrl: memeData.imageUrl,
      caption: memeData.caption,
      createdAt: ts,
      reactions: {},
    };

    this.currentSession = {
      ...this.currentSession,
      memes: [newMeme, ...this.currentSession.memes],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'MEME_ADDED',
      meme: newMeme,
    };
    this.broadcastMessage(msg, settings);
    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async toggleMemeReaction(
    memeId: string,
    emoji: string,
    userName: string,
    settings?: AppSettings,
  ) {
    if (this.access !== 'leader') {
      return this.tryParticipantAction({ type: 'reaction', memeId, emoji });
    }
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      memes: this.currentSession.memes.map((meme) => {
        if (meme.id !== memeId) return meme;

        const currentUsers = meme.reactions[emoji] || [];
        const hasReacted = currentUsers.includes(userName);
        const updatedUsers = hasReacted
          ? currentUsers.filter((u) => u !== userName)
          : [...currentUsers, userName];

        const updatedReactions = { ...meme.reactions };
        if (updatedUsers.length > 0) {
          updatedReactions[emoji] = updatedUsers;
        } else {
          delete updatedReactions[emoji];
        }

        return { ...meme, reactions: updatedReactions };
      }),
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }
}

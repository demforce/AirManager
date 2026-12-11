import { cache } from 'react';
import { getSessionActor } from '@/server/auth/session';

// Layout and page check the same current session independently. React shares
// the result only inside this server render, never across requests or users.
export const getRegistryActor = cache(getSessionActor);

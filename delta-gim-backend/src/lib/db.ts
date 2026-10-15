import mongoose from 'mongoose';

import { logger } from './logger.js';

const READY_STATES: Record<number, string> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
  99: 'uninitialized',
};

// Registered once per process so repeated connects do not stack listeners.
mongoose.connection.on('connected', () => logger.info('MongoDB connection established'));
mongoose.connection.on('disconnected', () => logger.warn('MongoDB connection closed'));
mongoose.connection.on('error', (error) =>
  logger.error({ err: error }, 'MongoDB connection error'),
);

/**
 * Establish the MongoDB connection before the server starts serving.
 * The URI is passed straight to the driver and never logged.
 */
export async function connect(uri: string): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
}

/** Close the connection during graceful shutdown. */
export async function disconnect(): Promise<void> {
  await mongoose.disconnect();
}

/** Human-readable mongoose ready state (0..3). */
export function connectionState(): string {
  return READY_STATES[mongoose.connection.readyState] ?? 'unknown';
}

/** True when the driver reports a healthy connection. */
export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

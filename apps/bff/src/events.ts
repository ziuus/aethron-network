import { MongoClient } from 'mongodb';
import { Kafka, type Consumer } from 'kafkajs';

export interface PushedEvent {
  type: string;
  version: number;
  payload: Record<string, unknown>;
  occurredAt?: string;
}

export interface EventPublisher {
  readonly lag?: number;
  readonly connected?:boolean;
  readonly failures?:number;
  archiveReady?():Promise<boolean>;
  readonly kind: string;
  start(handler: (event: PushedEvent) => void): Promise<void>;
  stop(): Promise<void>;
}

export class NoopPublisher implements EventPublisher {
  readonly kind = 'disabled';
  async start(): Promise<void> {}
  async stop(): Promise<void> {}
}

/** Parses a Debezium outbox envelope into the domain event carried in `after.payload`. */
export function parseCdcMessage(value: Buffer | string | null): PushedEvent | undefined {
  if (value == null) return undefined;
  const text = typeof value === 'string' ? value : value.toString('utf8');
  if (!text) return undefined;
  try {
    const raw = JSON.parse(text);
    const row = raw.payload?.after ?? raw.after ?? raw;
    const event = row.type ? row : typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
    if (typeof event?.type !== 'string') return;
    const version = Number(row.id ?? event.version);
    if (!Number.isSafeInteger(version) || version < 0) return;
    return { type: event.type, version, payload: event.payload ?? {}, occurredAt: event.occurredAt };
  } catch {
    return;
  }
}

/**
 * Genuine Debezium CDC consumer for the PostgreSQL outbox. Events are delivered after the
 * connector confirms the WAL offset; the BFF never invents domain events.
 */
export class KafkaCdcPublisher implements EventPublisher {
  readonly kind = 'debezium';
  connected=false;
  failures=0;
  async archiveReady(){if(!this.archive)return false;await this.archive.db().command({ping:1});return true}
  private readonly backlog = new Map<number, number>();
  get lag() {
    return [...this.backlog.values()].reduce((n, v) => n + v, 0);
  }
  private consumer?: Consumer;
  private readonly archive = process.env.MONGO_URL
    ? new MongoClient(process.env.MONGO_URL, { serverSelectionTimeoutMS: 2500 })
    : undefined;
  private handler?: (event: PushedEvent) => void;

  constructor(
    private readonly brokers: string[] = (process.env.KAFKA_BROKERS ?? 'localhost:9092').split(','),
    private readonly topic = process.env.OPERATING_MODE ? (process.env.AETHRON_REHEARSAL==='1'?'qa_':'sentinel_')+process.env.OPERATING_MODE+'.public.outbox':process.env.CDC_TOPIC ?? 'supplychain.public.outbox',
    private readonly groupId = (process.env.CDC_GROUP ?? 'sc-bff-cdc')+':'+(process.env.OPERATING_MODE??'simulation'),
  ) {}

  async start(handler: (event: PushedEvent) => void): Promise<void> {
    if(this.archive)await this.archive.db().command({ping:1});
    this.handler = handler;
    const kafka = new Kafka({ clientId: 'sc-bff', brokers: this.brokers, retry: { retries: 5 } });
    this.consumer = kafka.consumer({ groupId: this.groupId });
    this.consumer.on(this.consumer.events.END_BATCH_PROCESS, ({ payload }) =>
      this.backlog.set(payload.partition, Math.max(0, Number(payload.offsetLag))),
    );
    this.consumer.on(this.consumer.events.DISCONNECT,()=>{this.connected=false});
    this.consumer.on(this.consumer.events.CRASH,()=>{this.connected=false;this.failures++});
    this.consumer.on(this.consumer.events.GROUP_JOIN,()=>{this.connected=true});
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: this.topic, fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        const event = parseCdcMessage(message.value);
        if(!event){if(message.value)this.failures++;return}
        if (this.archive) {
          const _id = `${topic}:${partition}:${message.offset}`;
          await this.archive
            .db()
            .collection<PushedEvent & { _id: string }> (process.env.OPERATING_MODE?'history_'+process.env.OPERATING_MODE:'history')
            .updateOne({ _id }, { $setOnInsert: event }, { upsert: true });
        }
        this.handler?.(event);
      },
    });
  }

  async stop(): Promise<void> {
    await this.consumer?.disconnect();
    await this.archive?.close();
  }
}

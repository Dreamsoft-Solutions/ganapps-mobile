import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { MatchersV3, Pact } from '@pact-foundation/pact';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { authAPI } from '../src/api/endpoints/auth';
import type { businessesAPI } from '../src/api/endpoints/businesses';
import type { chatAPI } from '../src/api/endpoints/chat';
import type { friendsAPI } from '../src/api/endpoints/friends';
import type { ganapsAPI } from '../src/api/endpoints/ganaps';
import type { profileAPI } from '../src/api/endpoints/profile';
import type { ticketingAPI } from '../src/api/endpoints/ticketing';
import type { refreshAccessToken } from '../src/api/interceptors/refresh-token';
import type { useAuthStore } from '../src/store/auth.store';
import { isValidFriendCode } from '../src/utils/friends';

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-secure-store', () => ({
  setItemAsync: async (key: string, value: string) => {
    storage.set(key, value);
  },
  getItemAsync: async (key: string) => storage.get(key) ?? null,
  deleteItemAsync: async (key: string) => {
    storage.delete(key);
  },
}));

const pactDir = path.resolve('pacts');
const pact = new Pact({
  consumer: 'ganapps-mobile',
  provider: 'ganapps-server',
  dir: pactDir,
  logLevel: 'warn',
});
const {
  atLeastLike,
  boolean,
  eachLike,
  fromProviderState,
  integer,
  number,
  regex,
  string,
}: Pick<
  typeof MatchersV3,
  'atLeastLike' | 'boolean' | 'eachLike' | 'fromProviderState' | 'integer' | 'number' | 'regex' | 'string'
> = MatchersV3;
const responseHeaders = { 'Content-Type': 'application/json; charset=utf-8' };
const authHeaders = { Authorization: 'Bearer pact-token' };
const credentials = {
  email: 'user@example.com',
  password: 'SecurePassword123!',
};
const tokens = {
  accessToken: string('access-token'),
  refreshToken: string('refresh-token'),
  expiresIn: integer(900),
};
const user = {
  id: string('user-1'),
  email: string('user@example.com'),
  username: string('user'),
  interests: atLeastLike(string('music'), 0, 1),
  isVerified: boolean(true),
  createdAt: string('2026-01-01T00:00:00.000Z'),
};

async function client(
  url: string,
  authenticated = false,
): Promise<{
  authAPI: typeof authAPI;
  businessesAPI: typeof businessesAPI;
  chatAPI: typeof chatAPI;
  friendsAPI: typeof friendsAPI;
  ganapsAPI: typeof ganapsAPI;
  profileAPI: typeof profileAPI;
  ticketingAPI: typeof ticketingAPI;
  refreshAccessToken: typeof refreshAccessToken;
  useAuthStore: typeof useAuthStore;
}> {
  vi.stubEnv('EXPO_PUBLIC_API_URL', `${url}/api/v1`);
  vi.resetModules();
  const { useAuthStore } = await import('../src/store/auth.store');
  if (authenticated)
    useAuthStore.setState({
      token: 'pact-token',
      expiresAt: Date.now() + 900000,
    });
  const { authAPI } = await import('../src/api/endpoints/auth');
  const { businessesAPI } = await import('../src/api/endpoints/businesses');
  const { chatAPI } = await import('../src/api/endpoints/chat');
  const { friendsAPI } = await import('../src/api/endpoints/friends');
  const { ganapsAPI } = await import('../src/api/endpoints/ganaps');
  const { profileAPI } = await import('../src/api/endpoints/profile');
  const { ticketingAPI } = await import('../src/api/endpoints/ticketing');
  const { refreshAccessToken } = await import('../src/api/interceptors/refresh-token');
  return {
    authAPI,
    businessesAPI,
    chatAPI,
    friendsAPI,
    ganapsAPI,
    profileAPI,
    ticketingAPI,
    refreshAccessToken,
    useAuthStore,
  };
}

beforeAll(() => {
  mkdirSync(pactDir, { recursive: true });
  rmSync(path.join(pactDir, 'ganapps-mobile-ganapps-server.json'), {
    force: true,
  });
});

afterEach(() => {
  storage.clear();
  vi.unstubAllEnvs();
});

describe('mobile to server contract', () => {
  it('signs in and unwraps the session tokens', async () => {
    await pact
      .addInteraction()
      .given('a user can sign in')
      .uponReceiving('a mobile login request')
      .withRequest('POST', '/api/v1/auth/login', (request) => {
        request.headers({ 'Content-Type': 'application/json' }).jsonBody(credentials);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({ success: true, statusCode: 200, data: tokens });
      })
      .executeTest(async ({ url }) => {
        const { authAPI } = await client(url);
        await expect(authAPI.login(credentials)).resolves.toEqual({
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          expiresIn: 900,
        });
      });
  });

  it('returns the server error for invalid credentials', async () => {
    const input = { ...credentials, password: 'wrong-password' };
    await pact
      .addInteraction()
      .given('a user can sign in')
      .uponReceiving('a mobile login request with an incorrect password')
      .withRequest('POST', '/api/v1/auth/login', (request) => {
        request.headers({ 'Content-Type': 'application/json' }).jsonBody(input);
      })
      .willRespondWith(401, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: false,
          statusCode: 401,
          errorCode: 'UNAUTHORIZED',
          message: string('Invalid email or password'),
        });
      })
      .executeTest(async ({ url }) => {
        const { authAPI } = await client(url);
        await expect(authAPI.login(input)).rejects.toMatchObject({
          status: 401,
          errorCode: 'UNAUTHORIZED',
        });
      });
  });

  it('registers a user and returns the session and user', async () => {
    const input = {
      email: 'new@example.com',
      password: credentials.password,
      username: 'newuser',
    };
    await pact
      .addInteraction()
      .given('a user can register')
      .uponReceiving('a mobile registration request')
      .withRequest('POST', '/api/v1/auth/register', (request) => {
        request.headers({ 'Content-Type': 'application/json' }).jsonBody(input);
      })
      .willRespondWith(201, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 201,
          data: { ...tokens, user: { ...user, isVerified: boolean(false) } },
        });
      })
      .executeTest(async ({ url }) => {
        const { authAPI } = await client(url);
        await expect(authAPI.register(input)).resolves.toMatchObject({
          accessToken: 'access-token',
          user: { id: 'user-1' },
        });
      });
  });

  it('returns the signed-in user with the bearer token', async () => {
    await pact
      .addInteraction()
      .given('a user is signed in')
      .uponReceiving('a mobile profile request')
      .withRequest('GET', '/api/v1/auth/me', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({ success: true, statusCode: 200, data: user });
      })
      .executeTest(async ({ url }) => {
        const { authAPI, useAuthStore } = await client(url, true);
        await expect(
          authAPI.getMe({ expectedAuthSessionId: useAuthStore.getState().accountSessionId }),
        ).resolves.toMatchObject({
          id: 'user-1',
          email: 'user@example.com',
        });
      });
  });

  it('rotates and stores a refresh token', async () => {
    await pact
      .addInteraction()
      .given('a user has a valid refresh token')
      .uponReceiving('a mobile refresh request')
      .withRequest('POST', '/api/v1/auth/refresh', (request) => {
        request.headers({ 'Content-Type': 'application/json' }).jsonBody({
          // oxlint-disable-next-line eslint/no-template-curly-in-string -- Pact substitutes the provider's signed token.
          refreshToken: fromProviderState('${refreshToken}', 'pact-refresh-token'),
        });
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({ success: true, statusCode: 200, data: tokens });
      })
      .executeTest(async ({ url }) => {
        const { refreshAccessToken, useAuthStore } = await client(url);
        await expect(refreshAccessToken('pact-refresh-token')).resolves.toMatchObject({ accessToken: 'access-token' });
        await vi.waitFor(() => expect(useAuthStore.getState().token).toBe('access-token'));
        expect(storage.get('ganapps_refresh_token')).toBe('refresh-token');
      });
  });

  it('sends the account deletion confirmation and idempotency key', async () => {
    await pact
      .addInteraction()
      .given('a user can delete their account')
      .uponReceiving('a mobile account deletion request')
      .withRequest('DELETE', '/api/v1/auth/me', (request) => {
        request
          .headers({
            ...authHeaders,
            'Content-Type': 'application/json',
            'Idempotency-Key': 'deletion-request-1',
          })
          .jsonBody({ confirmationPhrase: 'DELETE MY ACCOUNT' });
      })
      .willRespondWith(202, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 202,
          data: {
            status: 'DELETED',
            deletedAt: string('2026-01-01T00:00:00.000Z'),
            firebaseIdentityDeletion: 'NOT_LINKED',
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { authAPI } = await client(url, true);
        await expect(authAPI.deleteAccount('DELETE MY ACCOUNT', 'deletion-request-1')).resolves.toMatchObject({
          status: 'DELETED',
          firebaseIdentityDeletion: 'NOT_LINKED',
        });
      });
  });

  it('loads the registration form for a Ganap', async () => {
    await pact
      .addInteraction()
      .given('a Ganap has a registration form')
      .uponReceiving('a mobile registration form request')
      .withRequest('GET', '/api/v1/ganaps/ganap-1/form-blocks', (request) => {
        request.headers(authHeaders).query({ scope: 'REGISTRATION' });
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: eachLike({
            id: string('block-1'),
            ganapId: string('ganap-1'),
            scope: 'REGISTRATION',
            type: 'TEXT',
            label: string('What should we know?'),
            isRequired: boolean(true),
            allowMultiple: boolean(false),
            order: integer(0),
            options: [],
          }),
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        await expect(ganapsAPI.listFormBlocks('ganap-1', 'REGISTRATION')).resolves.toMatchObject([
          { id: 'block-1', scope: 'REGISTRATION', type: 'TEXT' },
        ]);
      });
  });

  it('joins a Ganap and returns the server registration status', async () => {
    await pact
      .addInteraction()
      .given('a user can join a published Ganap')
      .uponReceiving('a mobile Ganap join request')
      .withRequest('POST', '/api/v1/ganaps/join-ganap/join', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(201, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 201,
          data: {
            id: string('registration-1'),
            userId: string('user-1'),
            ganapId: string('join-ganap'),
            status: 'REGISTERED',
            requiresForm: false,
            createdAt: string('2026-01-01T00:00:00.000Z'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        await expect(ganapsAPI.join('join-ganap')).resolves.toMatchObject({
          id: 'registration-1',
          status: 'REGISTERED',
          requiresForm: false,
        });
      });
  });

  it('sends the scanned QR code and scan time for check-in', async () => {
    const input = { qrHash: 'pact-qr-code', scannedAt: '2026-01-02T00:00:00.000Z' };
    await pact
      .addInteraction()
      .given('a registered user can check in')
      .uponReceiving('a mobile Ganap check-in request')
      .withRequest('POST', '/api/v1/ganaps/checkin-ganap/check-in', (request) => {
        request.headers({ ...authHeaders, 'Content-Type': 'application/json' }).jsonBody(input);
      })
      .willRespondWith(201, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 201,
          data: {
            id: string('registration-1'),
            userId: string('user-1'),
            ganapId: string('checkin-ganap'),
            status: 'ATTENDED',
            createdAt: string('2026-01-01T00:00:00.000Z'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        await expect(ganapsAPI.checkIn('checkin-ganap', input)).resolves.toMatchObject({
          id: 'registration-1',
          status: 'ATTENDED',
        });
      });
  });

  for (const { method, follow, followerCount } of [
    { method: 'PUT', follow: true, followerCount: 129 },
    { method: 'DELETE', follow: false, followerCount: 128 },
  ] as const) {
    it(`${follow ? 'follows' : 'unfollows'} a Business`, async () => {
      await pact
        .addInteraction()
        .given('a user can follow a Business')
        .uponReceiving(`a mobile Business ${follow ? 'follow' : 'unfollow'} request`)
        .withRequest(method, '/api/v1/businesses/business-1/follow', (request) => {
          request.headers(authHeaders);
        })
        .willRespondWith(200, (response) => {
          response.headers(responseHeaders).jsonBody({
            success: true,
            statusCode: 200,
            data: { followerCount: integer(followerCount), isFollowing: follow },
          });
        })
        .executeTest(async ({ url }) => {
          const { businessesAPI } = await client(url, true);
          const result = follow ? await businessesAPI.follow('business-1') : await businessesAPI.unfollow('business-1');
          expect(result).toEqual({ followerCount, isFollowing: follow });
        });
    });
  }

  it('loads the signed-in user Friend Code', async () => {
    await pact
      .addInteraction()
      .given('a user has a Friend Code')
      .uponReceiving('a mobile Friend Code request')
      .withRequest('GET', '/api/v1/friends/code', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            code: regex('^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{12}$', '0123456789AB'),
            issuedAt: string('2026-01-01T00:00:00.000Z'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { friendsAPI } = await client(url, true);
        const result = await friendsAPI.getCode();
        expect(result).toEqual({
          code: '0123456789AB',
          issuedAt: '2026-01-01T00:00:00.000Z',
        });
        expect(isValidFriendCode(result.code)).toBe(true);
      });
  });

  it('issues an expiring friend code', async () => {
    await pact
      .addInteraction()
      .given('a user can share an expiring friend code')
      .uponReceiving('a mobile expiring friend code request')
      .withRequest('POST', '/api/v1/friends/invites', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(201, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 201,
          data: {
            code: regex('^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{4}$', '7K3M-Q9XD'),
            expiresAt: string('2026-12-13T08:00:00.000Z'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { friendsAPI } = await client(url, true);
        const result = await friendsAPI.createInvite();
        expect(result).toEqual({ code: '7K3M-Q9XD', expiresAt: '2026-12-13T08:00:00.000Z' });
        expect(isValidFriendCode(result.code)).toBe(true);
      });
  });

  it('requests a short-lived Chat socket ticket', async () => {
    await pact
      .addInteraction()
      .given('a verified user can connect to Chat')
      .uponReceiving('a mobile Chat socket ticket request')
      .withRequest('POST', '/api/v1/chat/socket-ticket', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: { ticket: string('socket-ticket'), expiresIn: integer(60) },
        });
      })
      .executeTest(async ({ url }) => {
        const { chatAPI } = await client(url, true);
        await expect(chatAPI.getSocketTicket()).resolves.toEqual({ ticket: 'socket-ticket', expiresIn: 60 });
      });
  });

  it('resolves a read-only Event Chat session when the organizer turned chat off', async () => {
    await pact
      .addInteraction()
      .given('a registered attendee and an event whose organizer turned chat off')
      .uponReceiving('a request to resolve a chat-disabled Event Chat session')
      .withRequest('POST', '/api/v1/ganaps/chat-disabled-ganap/chat', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            conversationId: string('conversation-1'),
            ganapId: string('chat-disabled-ganap'),
            type: 'EVENT',
            capability: 'READ_ONLY',
            canRead: true,
            canSend: false,
            isBusinessOnly: false,
            ganapStatus: 'PUBLISHED',
            isChatEnabled: false,
            readOnlyReason: 'CHAT_DISABLED',
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { chatAPI } = await client(url, true);
        const session = await chatAPI.resolveSession('chat-disabled-ganap');
        expect(session.readOnlyReason).toBe('CHAT_DISABLED');
        expect(session.isChatEnabled).toBe(false);
      });
  });

  it('loads a filtered page of published Ganaps', async () => {
    await pact
      .addInteraction()
      .given('published Ganaps match the search')
      .uponReceiving('a mobile Ganap discovery request')
      .withRequest('GET', '/api/v1/ganaps', (request) => {
        request.query({ search: 'music', tag: 'community', limit: '5' });
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            items: eachLike({
              id: string('ganap-1'),
              title: string('Example Ganap'),
              businessId: string('business-1'),
              businessName: string('Example Business'),
              locationLat: number(10.7),
              locationLong: number(122.5),
              startDate: string('2026-01-01T00:00:00.000Z'),
              tags: eachLike(string('community')),
              registrationCount: integer(0),
            }),
            pagination: {
              total: integer(1),
              cursor: null,
              nextCursor: null,
              limit: integer(5),
            },
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url);
        await expect(ganapsAPI.list({ search: 'music', tag: 'community', limit: 5 })).resolves.toMatchObject({
          items: [{ id: 'ganap-1', title: 'Example Ganap' }],
          pagination: { total: 1, limit: 5 },
        });
      });
  });

  it('loads My Events with the post-attendance form state', async () => {
    await pact
      .addInteraction()
      .given('an attended user has a post-attendance form')
      .uponReceiving('a mobile My Events request')
      .withRequest('GET', '/api/v1/profile/me/joined-ganaps', (request) => {
        request.headers(authHeaders).query({ skip: '0', take: '20', time: 'PAST' });
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            items: eachLike({
              id: string('feedback-ganap'),
              businessId: string('business-1'),
              businessName: string('Example Business'),
              slug: string('feedback-ganap'),
              title: string('Example Ganap'),
              startDate: string('2026-01-01T00:00:00.000Z'),
              status: string('PUBLISHED'),
              tags: eachLike(string('community')),
              registrationStatus: 'ATTENDED',
              registeredAt: string('2026-01-01T00:00:00.000Z'),
              postAttendanceFormPolicy: regex('^(OPTIONAL|REQUIRED)$', 'OPTIONAL'),
              hasPostAttendanceForm: boolean(true),
              postAttendanceFormSubmittedAt: null,
            }),
            pagination: {
              total: integer(1),
              skip: integer(0),
              take: integer(20),
              pages: integer(1),
            },
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { profileAPI } = await client(url, true);
        await expect(profileAPI.listJoinedGanaps({ skip: 0, take: 20, time: 'PAST' })).resolves.toMatchObject({
          items: [
            {
              id: 'feedback-ganap',
              postAttendanceFormPolicy: 'OPTIONAL',
              hasPostAttendanceForm: true,
              postAttendanceFormSubmittedAt: null,
            },
          ],
        });
      });
  });

  it('submits the post-attendance form without a rating', async () => {
    const input = { answers: [{ formBlockId: 'feedback-block-1', textValue: 'Great event' }] };
    await pact
      .addInteraction()
      .given('an attended user has an unsubmitted optional post-attendance form')
      .uponReceiving('a mobile post-attendance form submission')
      .withRequest('POST', '/api/v1/ganaps/feedback-ganap/feedback', (request) => {
        request.headers({ ...authHeaders, 'Content-Type': 'application/json' }).jsonBody(input);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            myRating: null,
            postAttendanceFormSubmittedAt: string('2026-01-02T00:00:00.000Z'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        const result = await ganapsAPI.submitFeedback('feedback-ganap', input);
        expect(result.myRating).toBeNull();
        expect(result.postAttendanceFormSubmittedAt).toBe('2026-01-02T00:00:00.000Z');
      });
  });

  it('fetches a public Business profile by slug', async () => {
    const profile = {
      id: 'business-1',
      slug: 'example',
      name: 'Example Business',
      bio: 'Example bio',
      displayPicture: null,
      coverImage: null,
      address: null,
      locationLat: null,
      locationLong: null,
      isVerified: true,
      websiteUrl: null,
      publicContactEmail: null,
    };
    await pact
      .addInteraction()
      .given('an active Business has a public profile')
      .uponReceiving('a mobile public Business profile request')
      .withRequest('GET', '/api/v1/businesses/public/example', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({ success: true, statusCode: 200, data: profile });
      })
      .executeTest(async ({ url }) => {
        const { businessesAPI } = await client(url, true);
        await expect(businessesAPI.getPublicBySlug('example')).resolves.toEqual(profile);
      });
  });

  it('returns the server error for an unavailable public Business', async () => {
    await pact
      .addInteraction()
      .given('a Business is not available')
      .uponReceiving('a mobile public Business profile request for a missing Business')
      .withRequest('GET', '/api/v1/businesses/public/missing', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(404, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: false,
          statusCode: 404,
          errorCode: string('NOT_FOUND'),
          message: 'Business not available',
        });
      })
      .executeTest(async ({ url }) => {
        const { businessesAPI } = await client(url, true);
        await expect(businessesAPI.getPublicBySlug('missing')).rejects.toMatchObject({ status: 404 });
      });
  });

  it("loads a page of a Business's upcoming Ganaps with like and save totals", async () => {
    await pact
      .addInteraction()
      .given('a Business has listed Ganaps')
      .uponReceiving("a mobile organization page request for a Business's upcoming Ganaps")
      .withRequest('GET', '/api/v1/businesses/business-1/ganaps', (request) => {
        request.headers(authHeaders).query({ scope: 'upcoming', limit: '10' });
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            items: eachLike({
              id: string('listed-ganap'),
              businessId: string('business-1'),
              businessName: string('Example Business'),
              slug: string('listed-ganap'),
              title: string('Listed Ganap'),
              startDate: string('2100-01-01T00:00:00.000Z'),
              endDate: string('2100-01-01T04:00:00.000Z'),
              status: regex('PUBLISHED|ONGOING|COMPLETED', 'PUBLISHED'),
              tags: eachLike(string('community')),
              address: string('Iloilo City'),
              coverImage: null,
              bannerImage: null,
              mapPinImage: null,
              likesCount: integer(3),
              savesCount: integer(2),
              isLiked: boolean(true),
              isSaved: boolean(false),
            }),
            pagination: { cursor: null, nextCursor: null, limit: integer(10) },
            totals: { ganapCount: integer(1), likesCount: integer(3), savesCount: integer(2) },
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { businessesAPI } = await client(url, true);
        await expect(businessesAPI.listGanaps('business-1', { scope: 'upcoming', limit: 10 })).resolves.toMatchObject({
          items: [{ id: 'listed-ganap', likesCount: 3, savesCount: 2, isLiked: true, isSaved: false }],
          pagination: { nextCursor: null, limit: 10 },
          totals: { ganapCount: 1, likesCount: 3, savesCount: 2 },
        });
      });
  });

  it("returns the server error for an unavailable Business's Ganaps", async () => {
    await pact
      .addInteraction()
      .given('a Business is not available')
      .uponReceiving("a mobile organization page request for a missing Business's Ganaps")
      .withRequest('GET', '/api/v1/businesses/missing/ganaps', (request) => {
        request.headers(authHeaders).query({ scope: 'upcoming', limit: '10' });
      })
      .willRespondWith(404, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: false,
          statusCode: 404,
          errorCode: string('NOT_FOUND'),
          message: 'Business not found',
        });
      })
      .executeTest(async ({ url }) => {
        const { businessesAPI } = await client(url, true);
        await expect(businessesAPI.listGanaps('missing', { scope: 'upcoming', limit: 10 })).rejects.toMatchObject({
          status: 404,
        });
      });
  });
  it('loads the ticket menu of a ticketed Ganap', async () => {
    await pact
      .addInteraction()
      .given('a buyer can buy tickets for a Ganap')
      .uponReceiving('a mobile ticket menu request')
      .withRequest('GET', '/api/v1/ganaps/tix-ganap/ticket-types')
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            orderLimit: integer(4),
            feePayer: 'BUYER',
            types: eachLike({
              id: string('type-1'),
              name: string('General admission'),
              priceMinor: integer(50000),
              finalPriceMinor: integer(50762),
              remaining: integer(98),
              salesStartAt: null,
              salesEndAt: null,
              onSale: boolean(true),
            }),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ticketingAPI } = await client(url, true);
        await expect(ticketingAPI.listTypes('tix-ganap')).resolves.toMatchObject({
          orderLimit: 4,
          types: [{ id: 'type-1', onSale: true }],
        });
      });
  });

  it('loads the 2D layout of a Ganap to pick a spot', async () => {
    await pact
      .addInteraction()
      .given('a Ganap has a venue layout')
      .uponReceiving('a mobile venue layout request')
      .withRequest('GET', '/api/v1/ganaps/ganap-1/layout')
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            floors: eachLike({
              id: string('0b7e4d2a-9c3f-4e1a-8d5b-2f6a1c9e3b77'),
              name: string('Ground floor'),
              position: integer(0),
              width: number(30),
              height: number(20),
              backgroundImageUrl: string('https://example.com/plan.png'),
              elements: eachLike({
                id: string('6f1c2b1e-4a8d-4c1e-9b2a-0d3f5e7a9c11'),
                kind: string('TABLE'),
                label: string('Table 1'),
                x: number(4.5),
                y: number(3),
                width: number(1.5),
                height: number(1.5),
                rotation: number(0),
                rentable: boolean(true),
              }),
            }),
            spots: eachLike({
              elementId: string('6f1c2b1e-4a8d-4c1e-9b2a-0d3f5e7a9c11'),
              floorId: string('0b7e4d2a-9c3f-4e1a-8d5b-2f6a1c9e3b77'),
              kind: string('TABLE'),
              label: string('Table 1'),
              capacity: integer(4),
              ticketTypeId: string('type-1'),
              priceMinor: integer(200000),
              available: integer(4),
            }),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ticketingAPI } = await client(url, true);
        await expect(ticketingAPI.layout('ganap-1')).resolves.toMatchObject({
          floors: [{ name: 'Ground floor', elements: [{ kind: 'TABLE' }] }],
          spots: [{ kind: 'TABLE', capacity: 4, available: 4 }],
        });
      });
  });

  it('holds tickets with the registration answers and opens a QR Ph checkout', async () => {
    await pact
      .addInteraction()
      .given('a buyer can buy tickets for a Ganap')
      .uponReceiving('a mobile ticket order request with form answers')
      .withRequest('POST', '/api/v1/ganaps/tix-ganap/ticket-orders', (request) => {
        request.headers(authHeaders).jsonBody({
          ticketTypeId: 'type-1',
          quantity: 2,
          answers: [{ formBlockId: 'block-1', textValue: 'Juan' }],
        });
      })
      .willRespondWith(201, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 201,
          data: {
            id: string('order-1'),
            ganapId: string('tix-ganap'),
            ticketTypeId: string('type-1'),
            status: 'AWAITING_PAYMENT',
            quantity: integer(2),
            unitPriceMinor: integer(50000),
            feeMinor: integer(1523),
            totalMinor: integer(101523),
            feePayer: 'BUYER',
            holdExpiresAt: string('2026-12-12T03:15:00.000Z'),
            payWith: { method: 'qrph', qrCodeImage: string('data:image/png;base64,iVBORw0KGgo=') },
            paidAt: null,
            feeRefundable: boolean(false),
            feeNote: string('The processing fee is not refundable.'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ticketingAPI } = await client(url, true);
        await expect(
          ticketingAPI.createOrder('tix-ganap', {
            ticketTypeId: 'type-1',
            quantity: 2,
            answers: [{ formBlockId: 'block-1', textValue: 'Juan' }],
          }),
        ).resolves.toMatchObject({ id: 'order-1', status: 'AWAITING_PAYMENT', payWith: { method: 'qrph' } });
      });
  });

  it('reads a paid ticket order', async () => {
    await pact
      .addInteraction()
      .given('a buyer can buy tickets for a Ganap')
      .uponReceiving('a mobile ticket order status request')
      .withRequest('GET', '/api/v1/ticket-orders/order-1', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            id: string('order-1'),
            ganapId: string('tix-ganap'),
            ticketTypeId: string('type-1'),
            status: 'PAID',
            quantity: integer(2),
            unitPriceMinor: integer(50000),
            feeMinor: integer(1523),
            totalMinor: integer(101523),
            feePayer: 'BUYER',
            holdExpiresAt: string('2026-12-12T03:15:00.000Z'),
            payWith: null,
            paidAt: string('2026-12-12T03:05:00.000Z'),
            feeRefundable: boolean(false),
            feeNote: string('The processing fee is not refundable.'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ticketingAPI } = await client(url, true);
        await expect(ticketingAPI.getOrder('order-1')).resolves.toMatchObject({ status: 'PAID', feeRefundable: false });
      });
  });
  it('lists the tickets the user holds', async () => {
    await pact
      .addInteraction()
      .given('a ticket holder has tickets to show and send')
      .uponReceiving('a mobile my tickets request')
      .withRequest('GET', '/api/v1/me/tickets', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: eachLike({
            id: string('ticket-1'),
            ganapId: string('tix-ganap'),
            ganapTitle: string('Ticketed Ganap'),
            startDate: string('2100-01-01T10:00:00.000Z'),
            ticketTypeId: string('type-1'),
            ticketTypeName: string('General admission'),
            issuedOffline: boolean(false),
            received: boolean(false),
            canSend: boolean(true),
            usedAt: null,
            voidedAt: null,
          }),
        });
      })
      .executeTest(async ({ url }) => {
        const { ticketingAPI } = await client(url, true);
        const tickets = await ticketingAPI.myTickets();
        expect(tickets[0]).toMatchObject({ id: 'ticket-1', canSend: true, usedAt: null });
      });
  });

  it('loads the door-code credential of a held ticket', async () => {
    await pact
      .addInteraction()
      .given('a ticket holder has tickets to show and send')
      .uponReceiving('a mobile ticket credential request')
      .withRequest('GET', '/api/v1/tickets/ticket-1/credential', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            ticketId: string('ticket-1'),
            version: integer(1),
            secret: string('c2VjcmV0LXNlY3JldC1zZWNyZXQ'),
            periodSeconds: integer(30),
            digits: integer(8),
            algorithm: 'HMAC-SHA256',
            qrFormat: string('gt1.<ticketId>.<version>.<code>'),
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ticketingAPI } = await client(url, true);
        await expect(ticketingAPI.getCredential('ticket-1')).resolves.toMatchObject({
          ticketId: 'ticket-1',
          periodSeconds: 30,
          digits: 8,
        });
      });
  });

  it('sends an extra ticket to a friend', async () => {
    await pact
      .addInteraction()
      .given('a ticket holder has tickets to show and send')
      .uponReceiving('a mobile send ticket request')
      .withRequest('POST', '/api/v1/tickets/ticket-1/send', (request) => {
        request.headers(authHeaders).jsonBody({ friendUserId: 'friend-1' });
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: {
            id: string('ticket-1'),
            ganapId: string('tix-ganap'),
            ganapTitle: string('Ticketed Ganap'),
            startDate: string('2100-01-01T10:00:00.000Z'),
            ticketTypeId: string('type-1'),
            ticketTypeName: string('General admission'),
            issuedOffline: boolean(false),
            received: boolean(false),
            canSend: boolean(false),
            usedAt: null,
            voidedAt: null,
          },
        });
      })
      .executeTest(async ({ url }) => {
        const { ticketingAPI } = await client(url, true);
        await expect(ticketingAPI.sendTicket('ticket-1', 'friend-1')).resolves.toMatchObject({ canSend: false });
      });
  });

  /** A personal Ganap as the server returns it to its owner (#336). */
  const personalGanap = (title: string, status: 'PUBLISHED' | 'CANCELLED' = 'PUBLISHED') => ({
    id: string('personal-ganap'),
    businessId: null,
    ownerKind: 'PERSONAL',
    owner: { displayName: string('Ana Reyes'), username: string('ana'), avatar: null },
    isMine: true,
    slug: string('p-unguessable'),
    title,
    description: string(''),
    address: string('12 Mabini St, Iloilo City'),
    locationLat: number(10.72),
    locationLong: number(122.56),
    startDate: string('2100-01-01T10:00:00.000Z'),
    endDate: string('2100-01-01T13:00:00.000Z'),
    status,
    tags: [],
    registrationCount: integer(1),
  });

  it('posts a personal Ganap and gets it back as its owner', async () => {
    const input = {
      title: "Ana's birthday",
      address: '12 Mabini St, Iloilo City',
      locationLat: 10.72,
      locationLong: 122.56,
      startDate: '2100-01-01T10:00:00.000Z',
      endDate: '2100-01-01T13:00:00.000Z',
    };
    await pact
      .addInteraction()
      .given('a verified user can post a personal Ganap')
      .uponReceiving('a mobile personal Ganap create request')
      .withRequest('POST', '/api/v1/ganaps/personal', (request) => {
        request.headers(authHeaders).jsonBody(input);
      })
      .willRespondWith(201, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 201,
          data: personalGanap("Ana's birthday"),
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        await expect(ganapsAPI.createPersonal(input)).resolves.toMatchObject({
          id: 'personal-ganap',
          businessId: null,
          ownerKind: 'PERSONAL',
          isMine: true,
          owner: { displayName: 'Ana Reyes' },
        });
      });
  });

  it('refuses a personal Ganap past the active limit', async () => {
    const input = {
      title: 'One too many',
      address: '12 Mabini St, Iloilo City',
      locationLat: 10.72,
      locationLong: 122.56,
      startDate: '2100-01-01T10:00:00.000Z',
      endDate: '2100-01-01T13:00:00.000Z',
    };
    await pact
      .addInteraction()
      .given('a user is at their personal Ganap limit')
      .uponReceiving('a mobile personal Ganap create request past the limit')
      .withRequest('POST', '/api/v1/ganaps/personal', (request) => {
        request.headers(authHeaders).jsonBody(input);
      })
      .willRespondWith(409, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: false,
          statusCode: 409,
          errorCode: 'PERSONAL_GANAP_LIMIT_REACHED',
          message: string('You can have 3 active personal events at once'),
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        await expect(ganapsAPI.createPersonal(input)).rejects.toMatchObject({
          errorCode: 'PERSONAL_GANAP_LIMIT_REACHED',
          status: 409,
        });
      });
  });

  it('edits and cancels its own personal Ganap', async () => {
    await pact
      .addInteraction()
      .given('a user owns a personal Ganap')
      .uponReceiving('a mobile personal Ganap edit request')
      .withRequest('PATCH', '/api/v1/ganaps/personal/personal-ganap', (request) => {
        request.headers(authHeaders).jsonBody({ title: 'Moved to Sunday' });
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: personalGanap('Moved to Sunday'),
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        await expect(ganapsAPI.updatePersonal('personal-ganap', { title: 'Moved to Sunday' })).resolves.toMatchObject({
          title: 'Moved to Sunday',
          isMine: true,
        });
      });

    await pact
      .addInteraction()
      .given('a user owns a personal Ganap')
      .uponReceiving('a mobile personal Ganap cancel request')
      .withRequest('POST', '/api/v1/ganaps/personal/personal-ganap/cancel', (request) => {
        request.headers(authHeaders);
      })
      .willRespondWith(200, (response) => {
        response.headers(responseHeaders).jsonBody({
          success: true,
          statusCode: 200,
          data: personalGanap('Moved to Sunday', 'CANCELLED'),
        });
      })
      .executeTest(async ({ url }) => {
        const { ganapsAPI } = await client(url, true);
        await expect(ganapsAPI.cancelPersonal('personal-ganap')).resolves.toBeUndefined();
      });
  });
});

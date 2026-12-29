import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { getDataSourceToken } from '@nestjs/typeorm';
import { StorageModule } from '@infra/aws/s3/storage.module';
import { AppModule } from './../../src/app.module';
import { UserRole } from '@common/enums/role.enum';
import { ThrottlerGuard } from '@nestjs/throttler';

describe('UsersController (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    class MockStorageModule { }

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideModule(StorageModule)
      .useModule(MockStorageModule)
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.init();

    dataSource = app.get<DataSource>(getDataSourceToken());

    await dataSource.query('TRUNCATE TABLE "users" CASCADE;');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Rotas Públicas', () => {
    describe('POST /users', () => {
      it('Deve criar um usuário com sucesso', async () => {
        const unique = Date.now().toString() + Math.random().toString(36).substring(2, 7);
        const createUserDto = {
          username: `User-${unique}`,
          email: `testee2e-${unique}@eventer.com`,
          password: 'Password123!',
        };

        const response = await request(app.getHttpServer())
          .post('/users')
          .send(createUserDto)
          .expect(201);

        expect(response.body).toHaveProperty('id');
        expect(response.body.email).toBe(createUserDto.email);
        expect(response.body.username).toBe(createUserDto.username);
        expect(response.body).not.toHaveProperty('password');
      });

      it('Não deve permitir a criação de usuário com e-mail duplicado', async () => {
        const unique = Date.now().toString() + Math.random().toString(36).substring(2, 7);
        const createUserDto = {
          username: `Duplicado-${unique}`,
          email: `duplicado-${unique}@eventer.com`,
          password: 'Password123!',
        };

        await request(app.getHttpServer()).post('/users').send(createUserDto).expect(201);

        const response = await request(app.getHttpServer())
          .post('/users')
          .send(createUserDto)
          .expect(409);

        expect(response.body.message).toBe('Este e-mail já está em uso.');
      });

      it('Deve ignorar role ADMIN no cadastro público e criar usuário como USER', async () => {
        const unique = Date.now().toString() + Math.random().toString(36).substring(2, 7);
        const createUserDto = {
          username: `Escalation-${unique}`,
          email: `escalation-${unique}@eventer.com`,
          password: 'Password123!',
          role: UserRole.ADMIN,
        };

        const response = await request(app.getHttpServer())
          .post('/users')
          .send(createUserDto)
          .expect(201);

        expect(response.body.role).toBeUndefined();

        const [createdUser] = await dataSource.query(
          'SELECT role FROM "users" WHERE id = $1',
          [response.body.id],
        );
        expect(createdUser.role).toBe(UserRole.USER);
      });
    });
  });

  describe('Rotas Protegidas', () => {
    let accessToken: string;
    let adminToken: string;
    let authUserId: string;
    let adminUserId: string;
    let authUserEmail: string;

    beforeAll(async () => {
      const uniqueSuffix = Date.now().toString() + Math.random().toString(36).substring(2, 7);
      authUserEmail = `auth-${uniqueSuffix}@eventer.com`;

      const userDto = {
        username: `Auth-${uniqueSuffix}`,
        email: authUserEmail,
        password: 'Password123!',
      };

      const createRes = await request(app.getHttpServer()).post('/users').send(userDto);
      if (!createRes.body.id) {
        throw new Error(`Falha ao criar Auth User: ${JSON.stringify(createRes.body)}`);
      }
      authUserId = createRes.body.id;

      const loginRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: userDto.email, password: userDto.password });
      accessToken = loginRes.body.access_token;

      const adminUserDto = {
        username: `Admin-${uniqueSuffix}`,
        email: `admin-${uniqueSuffix}@eventer.com`,
        password: 'Password123!',
      };

      const adminRes = await request(app.getHttpServer()).post('/users').send(adminUserDto);
      if (!adminRes.body.id) {
        throw new Error(`Falha ao criar Admin User: ${JSON.stringify(adminRes.body)}`);
      }
      adminUserId = adminRes.body.id;

      await dataSource.query('UPDATE "users" SET role = $1 WHERE id = $2', [
        UserRole.ADMIN,
        adminUserId,
      ]);

      const adminLoginRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: adminUserDto.email, password: adminUserDto.password });
      adminToken = adminLoginRes.body.access_token;
    });

    describe('Bloqueio de Segurança', () => {
      it('Deve bloquear o acesso se não enviar o token (401 Unauthorized)', async () => {
        await request(app.getHttpServer())
          .get('/users')
          .expect(401);
      });
    });

    describe('GET /users', () => {
      it('Deve listar os usuários com paginação usando Admin Token', async () => {
        const response = await request(app.getHttpServer())
          .get('/users?page=1&limit=10')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('data');
        expect(Array.isArray(response.body.data)).toBe(true);
        expect(response.body.data.length).toBeGreaterThan(0);
        expect(response.body).toHaveProperty('meta');
      });
    });

    describe('GET /users/:id', () => {
      it('Deve buscar os detalhes de um usuário pelo ID', async () => {
        const response = await request(app.getHttpServer())
          .get(`/users/${authUserId}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        expect(response.body.id).toBe(authUserId);
        expect(response.body.email).toBe(authUserEmail);
      });

      it('Deve retornar 404 caso o usuário não exista', async () => {
        const fakeId = '00000000-0000-0000-0000-000000000000';

        await request(app.getHttpServer())
          .get(`/users/${fakeId}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(404);
      });
    });

    describe('PATCH /users/:id', () => {
      it('Deve atualizar os dados do usuário', async () => {
        const updateDto = { username: 'Nome Atualizado E2E' };

        const response = await request(app.getHttpServer())
          .patch(`/users/${authUserId}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body.username).toBe(updateDto.username);

        const getResponse = await request(app.getHttpServer())
          .get(`/users/${authUserId}`)
          .set('Authorization', `Bearer ${accessToken}`);

        expect(getResponse.body.username).toBe(updateDto.username);
      });
    });

    describe('DELETE /users/:id', () => {
      it('Deve deletar o usuário com sucesso (Soft Delete / 204 No Content)', async () => {
        await request(app.getHttpServer())
          .delete(`/users/${authUserId}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(204);

        await request(app.getHttpServer())
          .get(`/users/${authUserId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(404);
      });
    });
  });
});
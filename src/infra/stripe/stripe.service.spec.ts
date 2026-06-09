import { Test, TestingModule } from '@nestjs/testing';
import { StripeService } from './stripe.service';
import { ConfigService } from '@nestjs/config';
import { InternalServerErrorException, Logger } from '@nestjs/common';

describe('StripeService', () => {
  let service: StripeService;
  let configService: ConfigService;

  const mockConfigService = {
    getOrThrow: jest.fn((key: string) => {
      switch (key) {
        case 'STRIPE_SECRET_KEY':
          return 'sk_test_123';
        case 'FRONTEND_URL':
          return 'https://meusite.com';
        case 'STRIPE_WEBHOOK_SECRET':
          return 'whsec_test_123';
        default:
          throw new Error(`Variável de ambiente ${key} não mockada`);
      }
    }),
  };

  const mockStripeClient = {
    checkout: {
      sessions: {
        create: jest.fn(),
        expire: jest.fn(),
      },
    },
    webhooks: {
      constructEvent: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StripeService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<StripeService>(StripeService);
    configService = module.get<ConfigService>(ConfigService);

    (service as any).stripe = mockStripeClient;

    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createCheckoutSession', () => {
    it('deve criar uma sessão de checkout com sucesso incluindo imagem, datas e textos customizados', async () => {
      const mockSessionResponse = { id: 'cs_test_123', url: 'https://checkout.stripe.com/...' };
      mockStripeClient.checkout.sessions.create.mockResolvedValueOnce(mockSessionResponse);

      const options = {
        orderId: 'order_uuid_123',
        ticketName: 'Lote VIP',
        ticketDescription: 'Acesso antecipado e bar aberto.',
        unitPrice: 150.55,
        quantity: 2,
        eventTitle: 'Dev Summit 2026',
        coverImageUrl: 'https://meubucket.com/banner.png',
        eventDate: '10/10/2026',
        eventLocation: 'Centro de Convenções',
        customerEmail: 'cliente@teste.com',
      };

      const result = await service.createCheckoutSession(options);

      expect(result).toEqual(mockSessionResponse);

      expect(mockStripeClient.checkout.sessions.create).toHaveBeenCalledWith({
        payment_method_types: ['card'],
        customer_email: 'cliente@teste.com',
        line_items: [
          {
            price_data: {
              currency: 'brl',
              product_data: {
                name: `Dev Summit 2026 - Lote: Lote VIP`,
                description: 'Acesso antecipado e bar aberto.\nData: 10/10/2026\nLocal: Centro de Convenções',
                images: ['https://meubucket.com/banner.png'],
              },
              unit_amount: 15055,
            },
            quantity: 2,
          },
        ],
        mode: 'payment',
        submit_type: 'book',
        custom_text: {
          submit: {
            message: 'Atenção: Ingresso nominal e intransferível. Seus ingressos digitais serão enviados por e-mail imediatamente após a confirmação.',
          },
        },
        success_url: `https://meusite.com/events/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `https://meusite.com/events/canceled`,
        metadata: {
          orderId: 'order_uuid_123',
        },
      });
    });

    it('deve omitir a imagem, descrição extra e email se não forem fornecidos', async () => {
      const mockSessionResponse = { id: 'cs_test_123' };
      mockStripeClient.checkout.sessions.create.mockResolvedValueOnce(mockSessionResponse);

      const options = {
        orderId: 'order_uuid_123',
        ticketName: 'Pista',
        unitPrice: 50.00,
        quantity: 1,
        eventTitle: 'Show de Rock',
      };

      await service.createCheckoutSession(options);

      expect(mockStripeClient.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          line_items: [
            {
              price_data: {
                currency: 'brl',
                product_data: {
                  name: `Show de Rock - Lote: Pista`,
                },
                unit_amount: 5000,
              },
              quantity: 1,
            },
          ],
        }),
      );
      expect(mockStripeClient.checkout.sessions.create).not.toHaveBeenCalledWith(
        expect.objectContaining({
          customer_email: expect.any(String),
        })
      );
    });

    it('deve lançar InternalServerErrorException se o Stripe falhar na criação', async () => {
      const mockError = new Error('Stripe API Timeout');
      mockStripeClient.checkout.sessions.create.mockRejectedValueOnce(mockError);

      const loggerSpy = jest.spyOn(Logger.prototype, 'error');

      await expect(
        service.createCheckoutSession({
          orderId: '123',
          ticketName: 'Normal',
          unitPrice: 50,
          quantity: 1,
          eventTitle: 'Event',
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(loggerSpy).toHaveBeenCalledWith('Erro ao criar sessão no Stripe', mockError);
    });
  });

  describe('expireCheckoutSession', () => {
    it('deve chamar a API do Stripe para expirar a sessão', async () => {
      mockStripeClient.checkout.sessions.expire.mockResolvedValueOnce({ id: 'cs_test_123' });

      await service.expireCheckoutSession('cs_test_123');

      expect(mockStripeClient.checkout.sessions.expire).toHaveBeenCalledWith('cs_test_123');
    });

    it('deve lançar e registrar erro se a expiração falhar', async () => {
      const error = new Error('Session cannot be expired');
      mockStripeClient.checkout.sessions.expire.mockRejectedValueOnce(error);
      const loggerSpy = jest.spyOn(Logger.prototype, 'error');

      await expect(service.expireCheckoutSession('cs_test_123')).rejects.toThrow(error);

      expect(loggerSpy).toHaveBeenCalledWith('Erro ao expirar sessão cs_test_123 no Stripe', error);
    });
  });

  describe('constructEvent', () => {
    it('deve construir o evento webhook utilizando a chave correta', () => {
      const mockEvent = { type: 'checkout.session.completed', id: 'evt_123' };
      mockStripeClient.webhooks.constructEvent.mockReturnValueOnce(mockEvent);

      const result = service.constructEvent(Buffer.from('payload_data'), 'test_signature');

      expect(result).toEqual(mockEvent);
      expect(mockStripeClient.webhooks.constructEvent).toHaveBeenCalledWith(
        Buffer.from('payload_data'),
        'test_signature',
        'whsec_test_123',
      );
    });
  });
});
import { expect, it } from 'vitest';
import { Callables } from '@creativo/domains/contracts/ports';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  type GatewayCall,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import type { ProgramImageCall } from '@creativo/domains/marketing/components';
import {
  PositionId,
  ProgramImageId,
  ClientOperationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { programImageCallPorts } from './program-image.adapter';

it('forwards the addProgramImage operation and its id once and returns the decoded answer', async () => {
  const input: ProgramImageCall.Add = {
    programId: PositionId.of('role-barber'),
    stagedName: 'staged-0123456789',
    mediaWidth: 1600,
    mediaHeight: 900,
    operationId: unwrapOk(ClientOperationId.parse('op-program-00000001')),
  };
  const saved = { imageId: ProgramImageId.of('image-1') };
  const calls: GatewayCall[] = [];
  const gateway = scriptedGatewayPorts(
    { [Callables.AddProgramImage]: () => Result.ok(saved) },
    calls,
  );
  const ports = programImageCallPorts(gateway);
  expect(unwrapOk(await ports.addProgramImage(input))).toBe(saved);
  expect(calls).toEqual([{ callable: Callables.AddProgramImage, input }]);
  expect(calls[0]?.input).toBe(input);
});

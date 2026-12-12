import { SetMetadata } from '@nestjs/common';

export const REQUIRE_BRANCH_KEY = 'requireBranch';
export const RequireBranch = () => SetMetadata(REQUIRE_BRANCH_KEY, true);

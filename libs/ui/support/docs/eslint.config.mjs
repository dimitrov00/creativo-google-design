import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.shared.mjs';

export default [...nx.configs['flat/typescript'], ...baseConfig];
